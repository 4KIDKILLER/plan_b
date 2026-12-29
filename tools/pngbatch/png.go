package main

import (
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"hash/crc32"
	"image"
	"image/color"
	"image/png"
	"io"
	"os"
)

const (
	maxFileBytes = 64 << 20
	maxPixels    = 32 << 20
	signature    = "\x89PNG\r\n\x1a\n"
)

func readPNG(path string) ([]byte, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	b, err := io.ReadAll(io.LimitReader(f, maxFileBytes+1))
	if len(b) > maxFileBytes {
		return nil, errors.New("文件大于 64 MiB")
	}
	return b, err
}

// 保留原始的色彩、物理分辨率和文本数据。只从候选图提取新的像素编码。
type parts struct {
	header, body, end []byte
	before, after     [][]byte
	hasICC            bool
	skip              string
}

func parseChunks(data []byte) (parts, error) {
	var p parts
	if !bytes.HasPrefix(data, []byte(signature)) {
		return p, errors.New("PNG 文件头无效")
	}
	seenData := false
	data = data[len(signature):]
	for len(data) >= 12 {
		n := binary.BigEndian.Uint32(data)
		if uint64(n)+12 > uint64(len(data)) {
			return p, errors.New("PNG 数据块被截断")
		}
		chunk := data[:n+12]
		data = data[n+12:]
		kind := string(chunk[4:8])
		if crc32.ChecksumIEEE(chunk[4:n+8]) != binary.BigEndian.Uint32(chunk[n+8:]) {
			return p, fmt.Errorf("%s 校验失败", kind)
		}
		switch kind {
		case "IHDR":
			if n != 13 || p.header != nil {
				return p, errors.New("IHDR 格式错误")
			}
			p.header = chunk
			if chunk[16] == 16 {
				p.skip = "16 位 PNG"
			}
		case "acTL", "fcTL", "fdAT":
			p.skip = "APNG 动画"
		case "IDAT", "PLTE", "tRNS":
			p.body = append(p.body, chunk...)
			if kind == "IDAT" {
				seenData = true
			}
		case "iCCP", "sRGB", "gAMA", "cHRM", "pHYs", "tEXt", "zTXt", "iTXt", "eXIf", "tIME":
			if kind == "iCCP" {
				p.hasICC = true
			}
			if seenData {
				p.after = append(p.after, chunk)
			} else {
				p.before = append(p.before, chunk)
			}
		case "IEND":
			if p.header == nil || !seenData || n != 0 || len(data) != 0 {
				return p, errors.New("PNG 结构不完整或有尾随数据")
			}
			p.end = chunk
			return p, nil
		default:
			// 例如 bKGD 或 hIST 依赖具体的调色板或位深，通用重编码无法保证不变。
			p.skip = "特殊数据块 " + kind
		}
	}
	return p, errors.New("缺少 IEND")
}

func (src parts) withPixels(candidate parts) []byte {
	var out bytes.Buffer
	out.WriteString(signature)
	out.Write(candidate.header)
	for _, c := range src.before {
		out.Write(c)
	}
	out.Write(candidate.body)
	for _, c := range src.after {
		out.Write(c)
	}
	out.Write(candidate.end)
	return out.Bytes()
}

func optimize(src []byte, codecs []encoder) ([]byte, string, error) {
	original, err := parseChunks(src)
	if err != nil {
		return nil, "", err
	}
	config, err := png.DecodeConfig(bytes.NewReader(src))
	if err != nil {
		return nil, "", err
	}
	if original.skip != "" {
		return src, "原样复制：" + original.skip, nil
	}
	if config.Width > maxPixels/config.Height {
		return src, "原样复制：像素数过大", nil
	}
	img, err := png.Decode(bytes.NewReader(src))
	if err != nil {
		return nil, "", err
	}

	best, label := src, "原样复制：没有更小的结果"
	for _, codec := range codecs {
		encoded, err := codec.encode(src, img)
		if err != nil {
			return nil, "", fmt.Errorf("%s 编码失败：%w", codec.name, err)
		}
		candidate, err := parseChunks(encoded)
		if err != nil {
			return nil, "", fmt.Errorf("%s 输出异常：%w", codec.name, err)
		}
		if candidate.skip != "" {
			continue
		}
		// 灰度和 RGB 的 ICC 配置不通用。
		if original.hasICC && original.header[17]&2 != candidate.header[17]&2 {
			continue
		}
		if !bytes.Equal(original.header[8:16], candidate.header[8:16]) {
			continue
		}
		result := original.withPixels(candidate)
		if len(result) >= len(best) {
			continue
		}
		check, err := png.Decode(bytes.NewReader(result))
		if err != nil {
			return nil, "", fmt.Errorf("%s 回读失败：%w", codec.name, err)
		}
		if !samePixels(img, check) {
			if len(best) == len(src) {
				label = "原样复制：像素校验未通过"
			}
			continue
		}
		best, label = result, codec.name
	}
	return best, label, nil
}

// 只处理由 png.Decode 返回的 8 位及以下图片。直接比较非预乘 RGBA，
// 避免 alpha 为零或很小时隐藏的 RGB 被 Color.RGBA() 的预乘操作抹掉。
func samePixels(a, b image.Image) bool {
	if a.Bounds() != b.Bounds() {
		return false
	}
	if x, ok := a.(*image.NRGBA); ok {
		if y, ok := b.(*image.NRGBA); ok && x.Stride == y.Stride {
			return bytes.Equal(x.Pix, y.Pix)
		}
	}
	if x, ok := a.(*image.RGBA); ok {
		if y, ok := b.(*image.RGBA); ok && x.Stride == y.Stride {
			return bytes.Equal(x.Pix, y.Pix)
		}
	}
	rect := a.Bounds()
	for y := rect.Min.Y; y < rect.Max.Y; y++ {
		for x := rect.Min.X; x < rect.Max.X; x++ {
			if color.NRGBAModel.Convert(a.At(x, y)) != color.NRGBAModel.Convert(b.At(x, y)) {
				return false
			}
		}
	}
	return true
}
