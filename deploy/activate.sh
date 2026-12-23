#!/bin/bash
set -eu
cd /data/employee-box
: "${SHA:?Specify release SHA-256}"
pkg=upload-${SHA:0:9}/release.tar.gz
echo "$SHA  $pkg" | sha256sum -c -
id employee-box > /dev/null 2>&1 || useradd --system --shell /sbin/nologin --home-dir /data/employee-box employee-box
install -d -m 0700 -o employee-box -g employee-box data
install -d -m 0750 -o root -g employee-box config
if [ ! -e config/login.json ]; then
  install -m 0640 -o root -g employee-box /run/employee-box-login.json config/login.json
fi
rm -f /run/employee-box-login.json
mkdir -p releases/$SHA
tar -xzf "$pkg" -C releases/$SHA
chown -R root:employee-box releases/$SHA
chmod -R u=rwX,g=rX,o= releases/$SHA
ln -sfn "$PWD/releases/$SHA" current.new
mv -Tf current.new current
systemctl daemon-reload
systemctl enable employee-box.service employee-box-renew.timer
systemctl restart employee-box.service employee-box-renew.timer
sleep 1
systemctl is-active employee-box
curl -fsS -X POST -H "Content-Type: application/json" -d '{}' http://127.0.0.1:8788/api/mode
echo
nginx -t
systemctl reload nginx
sleep 1
curl -fsS --resolve yg.payymf.com:443:127.0.0.1 https://yg.payymf.com/ |head -c 130
echo
systemctl is-enabled employee-box-renew.timer
