#!/usr/bin/env bash
# 加密/解密小工具（混合加密：随机密钥 AES-256 加密内容，再用对方的 RSA 公钥加密这个随机密钥）
#   seal <对方公钥.pub> <输入文件> <输出文件>
#   unseal <自己私钥.pem> <输入文件> <输出文件>
seal() {
  local pub=$1 in=$2 out=$3 t k
  t=$(mktemp -d); k=$(openssl rand -hex 32)
  printf '%s' "$k" | openssl pkeyutl -encrypt -pubin -inkey "$pub" -pkeyopt rsa_padding_mode:oaep -out "$t/k"
  openssl enc -aes-256-cbc -pbkdf2 -salt -pass "pass:$k" -in "$in" -out "$t/d"
  tar -C "$t" -cf "$out" k d; rm -rf "$t"
}
unseal() {
  local pem=$1 in=$2 out=$3 t k
  t=$(mktemp -d); tar -C "$t" -xf "$in"
  k=$(openssl pkeyutl -decrypt -inkey "$pem" -pkeyopt rsa_padding_mode:oaep -in "$t/k") || { rm -rf "$t"; return 1; }
  [ -n "$k" ] || { rm -rf "$t"; return 1; }
  openssl enc -d -aes-256-cbc -pbkdf2 -pass "pass:$k" -in "$t/d" -out "$out" || { rm -rf "$t"; return 1; }
  rm -rf "$t"
}
