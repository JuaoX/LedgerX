#!/bin/sh
set -eu
umask 022
for file in /db/spring.flyway.password /db/spring.datasource.password /demo/demo.ana /demo/demo.leo /demo/demo.admin /grafana/password; do
  if [ ! -s "$file" ]; then
    od -An -N18 -tx1 /dev/urandom | tr -d ' \n' > "$file.tmp"
    test "$(wc -c < "$file.tmp")" -eq 36
    mv "$file.tmp" "$file"
  fi
done
