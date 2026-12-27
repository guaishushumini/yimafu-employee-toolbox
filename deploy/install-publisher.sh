#!/bin/bash
# One-time setup. Receives a public key, never a private key.
set -eu
umask 077
run=/usr/local/libexec
home=/var/lib/ymf-publish
sudoers=/etc/sudoers.d/ymf-publish
test "$(id -u)" = 0
test -d /etc/sudoers.d
test ! -e "$home"
test ! -e "$sudoers"
test ! -e "$run/ymf-box-gate"
test ! -e "$run/ymf-box-publish.py"
if id ymf-publish >/dev/null 2>&1; then exit 1; fi
ssh-keygen -lf publish.pub
[[ $(cat publish.pub) =~ ^ssh-ed25519\ [a-zA-Z0-9+/=]+\ ymf-employee-box-publish$ ]]
if [[ ! -d "$run" ]];then install -d -m755 "$run";fi
test "$(stat -c %u "$run")" = 0
test -z "$(find "$run" -maxdepth 0 -perm /022 -print)"
install -o root -g root -m755 box-gate.sh "$run/ymf-box-gate"
install -o root -g root -m644 box-publish.py "$run/ymf-box-publish.py"
python3 -I "$run/ymf-box-publish.py" status >/dev/null
for op in status check publish;do
 echo "ymf-publish ALL=(root) NOPASSWD: /usr/bin/python3 -I $run/ymf-box-publish.py $op"
done > rules
visudo -cf rules
useradd --system --user-group --no-create-home --home-dir "$home" --shell "$run/ymf-box-gate" ymf-publish
install -d -o root -g ymf-publish -m750 "$home" "$home/.ssh"
install -o root -g root -m440 rules "$sudoers"
runuser -u ymf-publish -- env SSH_ORIGINAL_COMMAND=status "$run/ymf-box-gate" >/dev/null
printf 'restrict,command="%s" %s\n' "$run/ymf-box-gate" "$(cat publish.pub)" > restricted
install -o root -g ymf-publish -m640 restricted "$home/.ssh/authorized_keys"
echo PUBLISH-KEY-OK
