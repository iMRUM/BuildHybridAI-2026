# Upload generated assets to Google Drive (`tools/drive-upload`)

Every two hours a systemd user timer copies `assets/generated/` (see its README) from the main checkout to the owner's Google Drive, into the folder "Hearthguard generated assets". It uses `rclone copy`, which adds and updates files and never deletes anything on Drive. A run missed while the laptop was off happens at the next boot. Only what is merged into the main checkout is uploaded, not work in progress in item worktrees.

## One-time setup (owner)

```bash
sudo apt install -y rclone
rclone config create hearthguard-drive drive scope drive.file   # opens a browser: sign in with your own Google account
bash tools/drive-upload/upload.sh --dry-run                      # shows what would be copied
bash tools/drive-upload/install.sh                               # starts the two-hourly timer
```

`scope drive.file` lets rclone see only the files it creates, not the rest of your Drive. The sign-in token lives in `~/.config/rclone/rclone.conf`, outside the repo.

## Use

```bash
bash tools/drive-upload/upload.sh                                # upload now
systemctl --user list-timers hearthguard-drive-upload.timer      # next run
journalctl --user -u hearthguard-drive-upload -n 30              # last runs
bash tools/drive-upload/install.sh --remove                      # stop it
bash tools/drive-upload/test.sh                                  # offline test (fake rclone)
```
