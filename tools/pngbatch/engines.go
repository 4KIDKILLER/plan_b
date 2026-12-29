package main

import (
	"bytes"
	"context"
	"fmt"
	"image"
	"image/png"
	"os/exec"
	"strconv"
	"strings"
	"time"
)

type encoder struct {
	name   string
	encode func([]byte, image.Image) ([]byte, error)
}

func engines(mode string, level int) ([]encoder, error) {
	if level < 0 || level > 6 {
		return nil, fmt.Errorf("-level 取值范围为 0 到 6")
	}
	goPNG := encoder{"Go", func(_ []byte, img image.Image) ([]byte, error) {
		var b bytes.Buffer
		enc := png.Encoder{CompressionLevel: png.BestCompression}
		err := enc.Encode(&b, img)
		return b.Bytes(), err
	}}
	oxi, oxiErr := exec.LookPath("oxipng")
	ff, ffErr := exec.LookPath("ffmpeg")
	if mode == "auto" {
		switch {
		case oxiErr == nil:
			mode = "oxipng"
		case ffErr == nil:
			mode = "ffmpeg"
		default:
			mode = "go"
		}
	}
	if mode == "go" {
		return []encoder{goPNG}, nil
	}
	if mode != "oxipng" && mode != "ffmpeg" && mode != "best" {
		return nil, fmt.Errorf("未知编码器 %q", mode)
	}
	var list []encoder
	if mode == "best" {
		list = append(list, goPNG)
	}
	if mode == "oxipng" || (mode == "best" && oxiErr == nil) {
		if oxiErr != nil {
			return nil, fmt.Errorf("找不到 oxipng，可改用 -engine go 或将程序加入 PATH")
		}
		// 不启用 --alpha，它允许修改透明像素中的 RGB。
		list = append(list, external("OxiPNG", oxi, "--quiet", "--stdout", "-o", strconv.Itoa(level), "-"))
	}
	if mode == "ffmpeg" || (mode == "best" && ffErr == nil) {
		if ffErr != nil {
			return nil, fmt.Errorf("找不到 ffmpeg，可改用 -engine go 或将程序加入 PATH")
		}
		// 尝试不同的行预测方式，PNG 的 compression_level 控制压缩开销，不降低画质。
		for _, pred := range []string{"mixed", "paeth", "none"} {
			list = append(list, external("FFmpeg/"+pred, ff,
				"-hide_banner", "-loglevel", "error", "-nostdin",
				"-f", "image2pipe", "-c:v", "png", "-i", "pipe:0",
				"-frames:v", "1", "-map_metadata", "-1", "-threads:v", "1",
				"-c:v", "png", "-compression_level", "9", "-pred", pred,
				"-f", "image2pipe", "pipe:1"))
		}
	}
	return list, nil
}

// 编码器只接收字节流，没有原图路径，也不会直接写入输出文件。
func external(label, program string, args ...string) encoder {
	return encoder{label, func(src []byte, _ image.Image) ([]byte, error) {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
		defer cancel()
		cmd := exec.CommandContext(ctx, program, args...)
		cmd.Stdin = bytes.NewReader(src)
		var stderr bytes.Buffer
		cmd.Stderr = &stderr
		data, err := cmd.Output()
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		if err != nil {
			return nil, fmt.Errorf("%w %s", err, strings.TrimSpace(stderr.String()))
		}
		return data, nil
	}}
}
