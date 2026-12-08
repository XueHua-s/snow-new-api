# Pelican showcase media

New API reads the Sub2API manifest using `PELICAN_SHOWCASE_SOURCE` and
`PELICAN_SHOWCASE_API_KEY`. Mount a directory of rendered videos read-only at
`PELICAN_SHOWCASE_MEDIA_DIR`. Only videos for entries in the current public
manifest and model catalog can be served.

For the Snow Router deployment, install this directory under
`/opt/snow-new-api/pelican-showcase/pelican-renderer`. Build the worker with
`docker build -t snow-pelican-renderer:1 .`, then install and enable the
included systemd timer. `refresh.py` reads the same dedicated gallery key
from `gallery-key` in the parent directory. It retrieves pending works via
the Sub2API loopback port, checks private literals and renders up to three
per run in a one-off container with no network or credentials. It publishes
WebM under `media/` using atomic renames. Use `journalctl -u
snow-pelican-refresh.service` to check refresh results.
