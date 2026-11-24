# Upload generated assets to Google Drive (`tools/drive-upload`)

**Runs on the Pi only, never on the laptop** (owner, 2026-11-22).

Every two hours a systemd user timer on the owner's always-on LAN Pi pulls `master` into the Pi's own clone of this repo, then copies `assets/generated/` (see its README) to the owner's Google Drive, into the folder "Hearthguard generated assets". It uses `rclone copy`, which adds and updates files and never deletes anything on Drive. If a pull fails (no network, GitHub down), it uploads what the clone already has.

It also uploads **every raw file the Pi generates** (owner, 2026-11-22), reviewed or not: each `~/hearthguard-*/tools/<tool>/.out` folder (for example `~/hearthguard-gen/tools/clipgen/.out` from `tools/clipgen/review/sync.sh gen`, and `~/hearthguard-media/tools/mediagen/.out` from `tools/mediagen/pi.sh run`) goes to `raw/<folder>/<tool>/` inside the same Drive folder. P70's live clips and their label sidecars (`~/hearthguard-live/clips`, Pi-only evaluation from third-party streams, never published) go to `raw/hearthguard-live/clips/`; its raw 5-minute segments stay on the Pi. The review page's copies (`~/hearthguard-review/clips`) are re-encodes of those files and are not uploaded. If one copy fails, the others still run and the service reports failure.

## One-time setup, on the Pi

1. **Read-only access to the private repo.** Make a key just for this, and add it as a read-only deploy key to the GitHub repo (Settings → Deploy keys, "Allow write access" off):

   ```bash
   ssh-keygen -t ed25519 -f ~/.ssh/hearthguard_deploy -N "" -C "pi drive upload (read-only)"
   cat ~/.ssh/hearthguard_deploy.pub      # paste into GitHub → Deploy keys
   ```

2. **The Pi's clone:**

   ```bash
   GIT_SSH_COMMAND="ssh -i ~/.ssh/hearthguard_deploy -o IdentitiesOnly=yes" \
     git clone git@github.com:<owner>/<repo>.git ~/hearthguard-repo
   git -C ~/hearthguard-repo config core.sshCommand "ssh -i ~/.ssh/hearthguard_deploy -o IdentitiesOnly=yes"
   ```

3. **rclone and the Drive sign-in.** The Pi has no browser, so the sign-in goes through an SSH tunnel from the laptop. Nothing is installed on the laptop.

   ```bash
   sudo apt install -y rclone
   # On the laptop, open the tunnel and keep it open:   ssh -L 53682:localhost:53682 <user>@<pi>
   # In that same SSH session on the Pi:
   rclone config create hearthguard-drive drive scope drive.file config_is_local=true
   # rclone prints a http://127.0.0.1:53682/auth?... link: open it in the laptop browser and sign in with your own Google account.
   ```

   `scope drive.file` lets rclone see only the files it creates, not the rest of your Drive. The token stays on the Pi in `~/.config/rclone/rclone.conf`.

4. **The timer:**

   ```bash
   loginctl enable-linger "$USER"                       # user timers run while nobody is logged in
   bash ~/hearthguard-repo/tools/drive-upload/upload.sh --dry-run
   bash ~/hearthguard-repo/tools/drive-upload/install.sh
   ```

## Use (on the Pi)

```bash
bash ~/hearthguard-repo/tools/drive-upload/upload.sh                # upload now (no pull)
DRIVE_PULL=1 bash ~/hearthguard-repo/tools/drive-upload/upload.sh   # pull, then upload
systemctl --user list-timers hearthguard-drive-upload.timer         # next run
journalctl --user -u hearthguard-drive-upload -n 30                 # last runs
bash ~/hearthguard-repo/tools/drive-upload/install.sh --remove      # stop it
bash tools/drive-upload/test.sh                                     # offline test (fake rclone and git; safe anywhere)
```
