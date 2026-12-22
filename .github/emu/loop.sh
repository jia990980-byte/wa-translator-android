#!/usr/bin/env bash
# 云端模拟器遥控循环（全部加密，公开仓库里只有乱码）
#   启动时自己生成一对密钥，把公钥 runner.pub 推到 shots 分支；私钥只在这台临时机器的内存盘里
#   每 8 秒看 control 分支的 cmd.bin（用 runner.pub 加密的指令），解密后执行
#   结果（截图 + 输出）用 client.pub 加密成 result.bin，推到 shots 分支
# 指令里可用：tap X Y / text "..." / key BACK / js '网页里运行的代码' / shot / adb ...
set -u
MIN=${1:-120}
END=$(( $(date +%s) + MIN * 60 ))
HERE="$GITHUB_WORKSPACE/.github/emu"
source "$HERE/seal.sh"
git config --global user.name "emu-bot"
git config --global user.email "emu-bot@users.noreply.github.com"
REPO_URL="https://x-access-token:${GH_TOKEN}@github.com/${GITHUB_REPOSITORY}.git"

SEC=/dev/shm/emu; mkdir -p $SEC; chmod 700 $SEC
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out $SEC/runner.pem 2>/dev/null
WORK=$(mktemp -d); export WORK

adb install -r "$GITHUB_WORKSPACE/app.apk" > /dev/null
adb shell pm grant com.wat.translator android.permission.RECORD_AUDIO > /dev/null 2>&1 || true
adb shell am start -n com.wat.translator/.MainActivity --ez wat_debug true > /dev/null
sleep 8

tap()  { adb shell input tap "$1" "$2"; }
text() { adb shell input text "$(printf '%s' "$1" | sed 's/ /%s/g')"; }
key()  { adb shell input keyevent "KEYCODE_$1"; }
js()   { node "$HERE/cdp.js" "$1"; }
shot() { adb exec-out screencap -p > "$WORK/shot.png"; }
export -f tap text key js shot
export HERE

rm -rf /tmp/shots && mkdir /tmp/shots && cd /tmp/shots && git init -q && git checkout -q -b shots && cd - > /dev/null
publish() {
  : > /tmp/shots/x
  rm -f /tmp/shots/*
  openssl pkey -in $SEC/runner.pem -pubout -out /tmp/shots/runner.pub
  tar -C "$WORK" -cf "$WORK/r.tar" out.txt $( [ -s "$WORK/shot.png" ] && echo shot.png )
  seal "$HERE/client.pub" "$WORK/r.tar" /tmp/shots/result.bin
  echo "$1" > /tmp/shots/done.txt
  (cd /tmp/shots && git add -A && git commit -qm "结果" && git push -q -f "$REPO_URL" shots) > /dev/null 2>&1 || echo "推送失败"
}

echo "已启动" > "$WORK/out.txt"; shot; publish "ready-$(date +%s)"
LAST=""
while [ "$(date +%s)" -lt "$END" ]; do
  sleep 8
  REF=$(git ls-remote "$REPO_URL" refs/heads/control 2>/dev/null | cut -f1)
  { [ -z "$REF" ] || [ "$REF" = "$LAST" ]; } && continue
  LAST=$REF
  git -C /tmp/shots fetch -q "$REPO_URL" control > /dev/null 2>&1 || continue
  git -C /tmp/shots show FETCH_HEAD:cmd.bin > "$WORK/cmd.bin" 2>/dev/null || continue
  unseal $SEC/runner.pem "$WORK/cmd.bin" "$WORK/cmd.sh" 2>/dev/null || { echo "指令解不开（可能是旧的）" > "$WORK/out.txt"; publish "$REF"; continue; }
  rm -f "$WORK/shot.png"
  ( cd "$GITHUB_WORKSPACE" && timeout 150 bash "$WORK/cmd.sh" ) > "$WORK/out.txt" 2>&1
  [ -s "$WORK/shot.png" ] || shot
  publish "$REF"
done
echo "时间到，模拟器关闭"
