// pngbatch 批量无损优化 PNG，不写入原素材目录。
package main

import (
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
)

func main() {
	if err := run(os.Args[1:], os.Stdout, os.Stderr); err != nil {
		fmt.Fprintln(os.Stderr, "错误：", err)
		os.Exit(1)
	}
}

func run(args []string, stdout, stderr io.Writer) error {
	flags := flag.NewFlagSet("pngbatch", flag.ContinueOnError)
	flags.SetOutput(stderr)
	in := flags.String("in", "", "一张 PNG 或包含多张 PNG 的目录（递归）")
	out := flags.String("out", "", "新建输出目录，必须位于输入目录外，不能已存在")
	mode := flags.String("engine", "auto", "auto、oxipng、ffmpeg、go 或 best")
	level := flags.Int("level", 2, "OxiPNG 优化级别 0 至 6，越高通常越慢")
	preview := flags.Bool("dry-run", false, "只计算压缩结果，不写文件")
	flags.Usage = func() {
		fmt.Fprintln(stderr, "用法：pngbatch -in 输入路径 -out 新目录 [-engine auto]")
		fmt.Fprintln(stderr, "试算：pngbatch -in 输入路径 -dry-run")
		flags.PrintDefaults()
	}
	if err := flags.Parse(args); err != nil {
		if errors.Is(err, flag.ErrHelp) {
			return nil
		}
		return err
	}
	if *in == "" || (!*preview && *out == "") || flags.NArg() != 0 {
		flags.Usage()
		return errors.New("请检查输入、输出路径及参数")
	}
	codecs, err := engines(*mode, *level)
	if err != nil {
		return err
	}
	root, files, err := inputs(*in)
	if err != nil {
		return err
	}
	if !*preview {
		if err := makeOutput(*out, *in); err != nil {
			return err
		}
		fmt.Fprintln(stdout, "输出目录：", *out)
	} else {
		fmt.Fprintln(stdout, "试算模式，不写入文件")
	}
	var names []string
	for _, c := range codecs {
		names = append(names, c.name)
	}
	fmt.Fprintf(stdout, "启用编码器：%s，共 %d 张 PNG\n", strings.Join(names, " / "), len(files))
	var before, after int64
	var smaller, failed, sidecars int
	for i, rel := range files {
		src := filepath.Join(root, rel)
		dst := filepath.Join(*out, rel)
		original, err := readPNG(src)
		var result []byte
		var label string
		if err == nil {
			result, label, err = optimize(original, codecs)
		}
		if err == nil && !*preview {
			err = writeNew(dst, result)
			if err == nil {
				var copied bool
				copied, err = copyPlist(src, dst)
				if copied {
					sidecars++
				}
			}
		}
		if err != nil {
			failed++
			fmt.Fprintf(stderr, "[%d/%d] %s 失败：%v\n", i+1, len(files), rel, err)
			continue
		}
		before += int64(len(original))
		after += int64(len(result))
		if len(result) < len(original) {
			smaller++
		}
		fmt.Fprintf(stdout, "[%d/%d] %s  %.1f → %.1f KiB  %s\n", i+1, len(files), rel, float64(len(original))/1024, float64(len(result))/1024, label)
	}
	saved := 0.0
	if before > 0 {
		saved = 100 * float64(before-after) / float64(before)
	}
	fmt.Fprintf(stdout, "PNG 合计 %.3f → %.3f MiB，节省 %.2f%% | 缩小 %d，保留 %d，失败 %d，复制 plist %d\n",
		float64(before)/(1<<20), float64(after)/(1<<20), saved, smaller, len(files)-failed-smaller, failed, sidecars)
	if failed > 0 {
		return errors.New("部分文件失败，请检查上方记录，输出可能不完整")
	}
	return nil
}

func inputs(path string) (string, []string, error) {
	path, err := filepath.Abs(path)
	if err != nil {
		return "", nil, err
	}
	info, err := os.Lstat(path)
	if err != nil {
		return "", nil, err
	}
	if info.Mode()&os.ModeSymlink != 0 {
		return "", nil, errors.New("不能将符号链接作为输入")
	}
	isPNG := func(s string) bool { return strings.EqualFold(filepath.Ext(s), ".png") }
	if !info.IsDir() {
		if !info.Mode().IsRegular() || !isPNG(path) {
			return "", nil, errors.New("输入应为 PNG 文件或目录")
		}
		return filepath.Dir(path), []string{filepath.Base(path)}, nil
	}
	var files []string
	err = filepath.WalkDir(path, func(file string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if !d.Type().IsRegular() || !isPNG(file) {
			return nil
		}
		rel, err := filepath.Rel(path, file)
		if err != nil {
			return err
		}
		files = append(files, rel)
		return nil
	})
	if err != nil {
		return "", nil, err
	}
	if len(files) == 0 {
		return "", nil, errors.New("找不到 PNG 文件")
	}
	return path, files, nil
}

// 逐级核对目标的现有祖先，防止通过目录别名或符号链接写回源目录。
func makeOutput(out, root string) error {
	path, err := filepath.Abs(out)
	if err != nil {
		return err
	}
	if _, err = os.Lstat(path); err == nil {
		return fmt.Errorf("输出目录已存在，请换一个新目录：%s", out)
	} else if !os.IsNotExist(err) {
		return err
	}
	source, err := os.Stat(root)
	if err != nil {
		return err
	}
	parent := filepath.Dir(path)
	for {
		if _, err := os.Lstat(parent); err == nil {
			break
		} else if !os.IsNotExist(err) {
			return err
		}
		parent = filepath.Dir(parent)
	}
	parent, err = filepath.EvalSymlinks(parent)
	if err != nil {
		return err
	}
	for {
		info, err := os.Stat(parent)
		if err != nil {
			return err
		}
		if os.SameFile(info, source) {
			return errors.New("输出目录不能放在输入目录内")
		}
		next := filepath.Dir(parent)
		if next == parent {
			break
		}
		parent = next
	}
	if err = os.MkdirAll(filepath.Dir(path), 0755); err != nil {
		return err
	}
	return os.Mkdir(path, 0755)
}

func writeNew(path string, data []byte) error {
	if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
		return err
	}
	f, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0644)
	if err != nil {
		return err
	}
	_, err = f.Write(data)
	if closeErr := f.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		_ = os.Remove(path)
	}
	return err
}

func copyPlist(src, dst string) (bool, error) {
	side := func(path string) string { return strings.TrimSuffix(path, filepath.Ext(path)) + ".plist" }
	info, err := os.Lstat(side(src))
	if os.IsNotExist(err) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if !info.Mode().IsRegular() {
		return false, nil
	}
	data, err := os.ReadFile(side(src))
	if err != nil {
		return false, err
	}
	err = writeNew(side(dst), data)
	return err == nil, err
}
