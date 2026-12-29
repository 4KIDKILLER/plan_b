package main

import (
	"bytes"
	"encoding/binary"
	"hash/crc32"
	"image"
	"image/color"
	"image/png"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
)

func encodeTestImage(t *testing.T, img image.Image, level png.CompressionLevel) []byte {
	t.Helper()
	var b bytes.Buffer
	enc := png.Encoder{CompressionLevel: level}
	if err := enc.Encode(&b, img); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

func testChunk(name, contents string) []byte {
	var b bytes.Buffer
	binary.Write(&b, binary.BigEndian, uint32(len(contents)))
	b.WriteString(name + contents)
	binary.Write(&b, binary.BigEndian, crc32.ChecksumIEEE([]byte(name+contents)))
	return b.Bytes()
}

func transparentPattern() *image.NRGBA {
	im := image.NewNRGBA(image.Rect(0, 0, 160, 100))
	for y := 0; y < 100; y++ {
		for x := 0; x < 160; x++ {
			im.SetNRGBA(x, y, color.NRGBA{96, 188, byte(y), byte((x % 4) * 85)})
		}
	}
	return im
}

func TestPreservesSamplesAndMetadata(t *testing.T) {
	im := transparentPattern()
	raw := encodeTestImage(t, im, png.NoCompression)
	head := testChunk("pHYs", "\x00\x00\x0E\xC4\x00\x00\x0E\xC4\x01")
	tail := testChunk("tEXt", "Title\x00Cocos")
	src := bytes.Join([][]byte{raw[:33], head, raw[33 : len(raw)-12], tail, raw[len(raw)-12:]}, nil)
	for _, name := range []string{"go", "ffmpeg", "oxipng", "best"} {
		t.Run(name, func(t *testing.T) {
			if name == "ffmpeg" || name == "oxipng" {
				if _, err := exec.LookPath(name); err != nil {
					t.Skip("未安装 " + name)
				}
			}
			codecs, err := engines(name, 2)
			if err != nil {
				t.Fatal(err)
			}
			result, _, err := optimize(src, codecs)
			if err != nil {
				t.Fatal(err)
			}
			if len(result) >= len(src) || !bytes.Contains(result, head) || !bytes.Contains(result, tail) {
				t.Fatal("没有缩小或丢失附加数据")
			}
			got, err := png.Decode(bytes.NewReader(result))
			if err != nil || !samePixels(got, im) {
				t.Fatal("像素不一致", err)
			}
		})
	}
}

func TestRejectsChangedHiddenRGBAndLargerOutput(t *testing.T) {
	im := transparentPattern()
	raw := encodeTestImage(t, im, png.NoCompression)
	im.Pix[0]++ // 第一个像素的透明度为零，肉眼无法看到这一处差异。
	bad := encodeTestImage(t, im, png.BestCompression)
	if len(bad) >= len(raw) {
		t.Fatal("测试需要一个体积更小的错误候选")
	}
	larger := bytes.Join([][]byte{raw[:33], testChunk("tEXt", "Note\x00extra"), raw[33:]}, nil)
	for _, pair := range [][2][]byte{{raw, bad}, {bad, larger}} {
		fake := encoder{"test", func([]byte, image.Image) ([]byte, error) { return pair[1], nil }}
		got, _, err := optimize(pair[0], []encoder{fake})
		if err != nil || !bytes.Equal(got, pair[0]) {
			t.Fatal("未原样回退", err)
		}
	}
}

func TestIndexedTransparency(t *testing.T) {
	palette := color.Palette{color.NRGBA{12, 34, 56, 0}, color.NRGBA{11, 80, 241, 100}}
	indexed := image.NewPaletted(image.Rect(0, 0, 64, 64), palette)
	for i := range indexed.Pix {
		indexed.Pix[i] = uint8(i % 2)
	}
	codecs, _ := engines("go", 2)
	src := encodeTestImage(t, indexed, png.NoCompression)
	result, _, err := optimize(src, codecs)
	if err != nil {
		t.Fatal(err)
	}
	im, err := png.Decode(bytes.NewReader(result))
	if err != nil || !samePixels(im, indexed) {
		t.Fatal("索引色透明度或色值变化", err)
	}
	palette[0] = color.NRGBA{99, 34, 56, 0}
	if samePixels(im, indexed) {
		t.Fatal("透明调色板 RGB 变化未被检测")
	}
}

func TestSkipUnsupportedAndRejectCorruption(t *testing.T) {
	raw := cliPNG(t)
	apng := bytes.Join([][]byte{raw[:33], testChunk("acTL", "\x00\x00\x00\x02\x00\x00\x00\x00"), raw[33:]}, nil)
	for _, src := range [][]byte{apng, encodeTestImage(t, image.NewGray16(image.Rect(0, 0, 4, 4)), png.NoCompression)} {
		fake := encoder{"test", func([]byte, image.Image) ([]byte, error) { t.Fatal("不应解为单帧 8 位图片"); return nil, nil }}
		got, _, err := optimize(src, []encoder{fake})
		if err != nil || !bytes.Equal(got, src) {
			t.Fatal("未保留特殊格式", err)
		}
	}
	raw[len(raw)-1] ^= 1
	for _, s := range [][]byte{nil, raw, raw[:31]} {
		if _, _, err := optimize(s, nil); err == nil {
			t.Fatal("没有识别损坏 PNG")
		}
	}
}

func TestDryRunAndInvalidOptions(t *testing.T) {
	dir := t.TempDir()
	src, dst := filepath.Join(dir, "文件.PNG"), filepath.Join(dir, "new")
	cliWrite(t, src, cliPNG(t))
	if err := run([]string{"-in", src, "-out", dst, "-dry-run", "-engine", "go"}, io.Discard, io.Discard); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(dst); !os.IsNotExist(err) {
		t.Fatal("试算不应产生文件")
	}
	for _, args := range [][]string{{"-engine", "bad"}, {"-level", "7"}, {"-level", "-1"}} {
		if run(append([]string{"-in", src, "-out", dst}, args...), io.Discard, io.Discard) == nil {
			t.Fatal("未拒绝参数", args)
		}
	}
}
