# PNG 批量无损压缩

一个独立的 Go 工具，可以压缩单张 PNG、序列帧文件夹或带有同名 `.plist` 的图集。**只改变文件占用的字节数，保留宽高和解码后的 RGBA 像素。** 压缩在本机运行，不传输图片，不接入 Cocos 构建流程。

## Mac 上直接使用

1. 在 Mac 版工具目录中双击 `批量压缩PNG.command`，选择包含 PNG 的文件夹。程序会遍历子目录。
2. 选择保存位置，例如桌面。建议选在整个 Cocos 项目之外。工具会创建类似 `PNG-20261229-120000` 的文件夹。
3. 在终端查看逐图结果和总节省比例。成功时自动打开输出目录。若有失败，先看报错，已处理的文件仍然保留。

双击入口使用 `auto`。随附的 Intel Mac 便携 ZIP 内含 Go 程序、OxiPNG 10.2.1 和对应 MIT 许可证，无需安装 Go。FFmpeg 是可选工具，未收进便携 ZIP。本机解压目录额外配有测试用的 FFmpeg。请保留启动脚本、程序和 `bin` 子目录之间的相对位置。

## 从终端运行

在带有 `批量压缩PNG.command` 的目录打开终端。下面的示例使用临时变量指定输入文件夹。选择器和命令行调用的是同一个 Go 程序，传入命令行参数后不会弹出选择器。

```sh
src="$HOME/Documents/project/plan_b/assets/Image/galaxy-enemies-png/03-boss"

# 先试算，完全不写入输出文件
./批量压缩PNG.command -in "$src" -dry-run

# 只优化一张 PNG，输出到全新目录
./批量压缩PNG.command -in "$src/flight/boss_flight_01.png" -out "$HOME/Desktop/PNG-one"

# 尝试所有可用编码器，逐图取最小合格结果
./批量压缩PNG.command -in "$src" -out "$HOME/Desktop/PNG-best" -engine best

# 指定 FFmpeg。使用便携 ZIP 时，需先在本机安装 ffmpeg 或将其放在 bin 下
./批量压缩PNG.command -in "$src" -out "$HOME/Desktop/PNG-ffmpeg" -engine ffmpeg
```

`-out` 始终指向**尚不存在的目录**。每次重跑请换一个目录名。预览参数 `-dry-run` 会实际执行编码和校验，只省略写文件的步骤。

| `-engine` | 行为 |
| --- | --- |
| `auto` | 默认。按 OxiPNG、FFmpeg、纯 Go 的顺序选第一个可用的编码器 |
| `oxipng` | 调用本地 OxiPNG。可选 `-level 0` 到 `-level 6`，默认 2。级别越高一般越慢，画质不变 |
| `ffmpeg` | 使用 PNG 编码器和压缩级别 9，尝试 mixed、paeth、none 三种行预测方式 |
| `go` | 仅使用 Go 标准库 `image/png` 的 BestCompression，适合没有其他工具的机器 |
| `best` | 尝试 Go 和所有能找到的外部编码器，逐张比较合格结果。运行时间也最长 |

直接执行 Go 二进制时，外部工具按系统 `PATH` 查找。双击入口还会优先检查随附的 `bin` 目录。若主动指定缺失的编码器，工具会报错。若使用 Homebrew，可以按需执行 `brew install ffmpeg` 或 `brew install oxipng`。

## 如何判断结果

- 校验 PNG 数据块的 CRC，并在编码后重新解码。只有宽高一致、每个像素的红绿蓝和透明度相同、**整个文件更小**时，才保存新的编码。透明度为零的像素也比较隐藏的颜色。其他合格原图按原字节复制。
- 保留原始的常见色彩描述、像素物理密度、PNG 文本和 EXIF 等信息。不会主动清理隐私元数据。若遇到不熟悉或依赖原始调色板的数据块，直接复制原文件。
- 本版优化 8 位及以下的静态 PNG。APNG、16 位 PNG 及超过 33,554,432 像素的 PNG 原样复制。单文件大于 64 MiB、读取失败、编码器执行失败或检测到损坏时报告错误。每次外部编码的超时时间为 5 分钟。
- 递归模式保留相对目录和文件名，不跟随符号链接。仅复制 PNG 和旁边同名的 `.plist`，不复制 `.meta`、动画脚本、其他图片格式和无关文件。总节省比例只统计成功处理的 PNG。
- 例如，原图集尺寸为 2560 × 3840，压缩后仍是 2560 × 3840，切帧坐标不需要变动。无损压缩不会让宽高变成 2 的幂，也不会降低同尺寸 RGBA 纹理的显存需求。
- 若以后决定将结果用于项目，先备份并核对图片，再替换对应的 PNG 文件，保留原项目中的 `.meta` 和 `.plist`。重新构建后，再比较小游戏分包的大小。若构建环节重新编码图片，最终节省比例可能不同。

## 学习和测试源码

Go 1.22 或更高版本即可，Go 模块没有第三方依赖。从本目录或便携包的 `source` 目录执行以下命令。

```sh
go test -v ./...
go vet ./...
go build -trimpath -o pngbatch .
./pngbatch -h
./pngbatch -engine go -in /path/to/images -dry-run
```

测试会在能找到 FFmpeg 和 OxiPNG 时自动验证它们，缺少对应工具时会跳过该项。建议依次阅读以下文件。

- `main.go` 负责路径检查、遍历、输出保护、复制图集索引和统计。
- `engines.go` 用 `exec.CommandContext` 调用外部编码器。用标准输入传递原图字节，标准输出回收候选 PNG，文件名不会拼进 shell 命令。
- `png.go` 负责识别 PNG 数据块、保留附加信息、逐像素检验和选择较小的文件。
- `cli_test.go` 与 `png_test.go` 备有文件夹、透明通道、调色板、异常输入和试算等示例。

外部工具可查阅 [OxiPNG 官方使用说明](https://github.com/oxipng/oxipng) 和 [FFmpeg PNG 编码器](https://ffmpeg.org/doxygen/trunk/pngenc_8c_source.html)。
