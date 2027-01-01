#!/bin/bash
cd -- "$(dirname -- "$0")" || exit 1
/bin/bash ./start.sh
status=$?
if [ "$status" != 0 ] && [ "$status" != 130 ] && [ -t 0 ]; then
  read -r -p "Press Return to close… " answer
fi
exit "$status"
