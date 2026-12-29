package main

import (
	"bytes"
	"image"
	"image/png"
	"io"
	"os"
	"path/filepath"
	"testing"
)

func cliRun(in, out string) error {
	return run([]string{"-in", in, "-out", out, "-engine", "go"}, io.Discard, io.Discard)
}

func cliWrite(t *testing.T, path string, data []byte) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, data, 0644); err != nil {
		t.Fatal(err)
	}
}

func cliCheckFile(t *testing.T, path string, want []byte) {
	t.Helper()
	got, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) == 0 || (want != nil && !bytes.Equal(got, want)) {
		t.Errorf("unexpected contents of %s", path)
	}
}

func cliCheckAbsent(t *testing.T, path string) {
	t.Helper()
	if _, err := os.Lstat(path); !os.IsNotExist(err) {
		t.Errorf("expected %s to be absent, got %v", path, err)
	}
}

func cliPNG(t *testing.T) []byte {
	t.Helper()
	var buf bytes.Buffer
	if err := png.Encode(&buf, image.NewNRGBA(image.Rect(0, 0, 2, 2))); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func TestCLISingleAndDirectory(t *testing.T) {
	root := t.TempDir()
	src := filepath.Join(root, "游戏 素材")
	img, plist := cliPNG(t), []byte("<plist><dict/></plist>\n")
	inputs := map[string][]byte{
		"boss.png":          img,
		"boss.plist":        plist,
		"boss.png.meta":     []byte("image uuid"),
		"boss.plist.meta":   []byte("atlas uuid"),
		"unused.plist":      plist,
		"notes.txt":         []byte("notes"),
		"frames/boss.png":   img,
		"frames/boss.plist": plist,
	}
	for name, data := range inputs {
		cliWrite(t, filepath.Join(src, name), data)
	}
	for _, kind := range []string{"single", "directory"} {
		t.Run(kind, func(t *testing.T) {
			in, out := src, filepath.Join(root, kind)
			if kind == "single" {
				in = filepath.Join(src, "boss.png")
			}
			if err := cliRun(in, out); err != nil {
				t.Fatal(err)
			}
			for name, data := range inputs {
				cliCheckFile(t, filepath.Join(src, name), data)
				dst := filepath.Join(out, name)
				switch {
				case kind == "single" && filepath.Dir(name) != ".":
					cliCheckAbsent(t, dst)
				case filepath.Base(name) == "boss.png":
					cliCheckFile(t, dst, nil)
				case filepath.Base(name) == "boss.plist":
					cliCheckFile(t, dst, plist)
				default:
					cliCheckAbsent(t, dst)
				}
			}
		})
	}
}

func TestCLIRejectsUnsafeOutputAndEmptyInput(t *testing.T) {
	root := t.TempDir()
	src, existing, empty := filepath.Join(root, "src"), filepath.Join(root, "existing"), t.TempDir()
	img, marker := cliPNG(t), []byte("keep me")
	cliWrite(t, filepath.Join(src, "boss.png"), img)
	cliWrite(t, filepath.Join(existing, "boss.png"), marker)
	for _, tc := range []struct{ in, out string }{
		{src, src},
		{src, existing},
		{src, empty},
		{src, filepath.Join(src, "nested")},
		{empty, filepath.Join(root, "no-images")},
	} {
		if err := cliRun(tc.in, tc.out); err == nil {
			t.Errorf("expected rejection of %s -> %s", tc.in, tc.out)
		}
	}
	cliCheckFile(t, filepath.Join(src, "boss.png"), img)
	cliCheckFile(t, filepath.Join(existing, "boss.png"), marker)
	cliCheckAbsent(t, filepath.Join(src, "nested"))
	cliCheckAbsent(t, filepath.Join(empty, "boss.png"))
	cliCheckAbsent(t, filepath.Join(root, "no-images"))
}

func TestCLISkipsSymbolicLinks(t *testing.T) {
	root := t.TempDir()
	src, out := filepath.Join(root, "src"), filepath.Join(root, "out")
	external := filepath.Join(root, "external", "other.png")
	cliWrite(t, external, cliPNG(t))
	cliWrite(t, filepath.Join(src, "boss.png"), cliPNG(t))
	links := map[string]string{"alias.png": external, "dir": filepath.Dir(external), "boss.plist": external}
	for name, target := range links {
		if err := os.Symlink(target, filepath.Join(src, name)); err != nil {
			t.Skipf("symlinks unavailable: %v", err)
		}
	}
	if err := cliRun(src, out); err != nil {
		t.Fatal(err)
	}
	cliCheckFile(t, filepath.Join(out, "boss.png"), nil)
	for name := range links {
		cliCheckAbsent(t, filepath.Join(out, name))
	}
}
