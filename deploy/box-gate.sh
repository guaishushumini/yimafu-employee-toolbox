#!/bin/sh
case "${SSH_ORIGINAL_COMMAND-}" in
    status|check|publish)
        exec /usr/bin/sudo -n /usr/bin/python3 -I /usr/local/libexec/ymf-box-publish.py "$SSH_ORIGINAL_COMMAND" ;;
    *) echo 'Only employee-box status, check and publish are allowed.' >&2; exit 64 ;;
esac
