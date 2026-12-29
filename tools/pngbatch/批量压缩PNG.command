#!/bin/zsh -f
# 双击使用系统文件夹选择器。传入命令行参数时则直接转发给 pngbatch。
set -eu
here=${0:A:h}
export PATH="$here/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
if (( $# )); then
    exec "$here/pngbatch" "$@"
fi

print 'PNG 批量无损压缩'
print '第 1 步选原图文件夹，第 2 步选保存位置。输出会放进新的带时间戳的文件夹。'
print 'Cocos 项目建议把输出放在 assets 外，例如桌面。'
input_dir=$(/usr/bin/osascript -e 'POSIX path of (choose folder with prompt "选择原图文件夹，包含子目录")') || exit 0
parent_dir=$(/usr/bin/osascript -e 'POSIX path of (choose folder with prompt "选择保存位置，请选原图目录以外的位置")') || exit 0
dest="${parent_dir%/}/PNG-$(/bin/date +%Y%m%d-%H%M%S)"
print "原图文件夹：$input_dir"
if "$here/pngbatch" -in "$input_dir" -out "$dest" -engine auto; then
    print "已完成：$dest"
    /usr/bin/open "$dest"
else
    print '操作未全部完成，请核对上面的提示。原图未修改。'
    exit 1
fi
