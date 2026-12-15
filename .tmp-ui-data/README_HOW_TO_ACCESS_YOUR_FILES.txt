==============================================================
  MyNAS — YOUR PRIVATE CLOUD (DIRECT COMPUTER ACCESS GUIDE)
==============================================================

Your files are stored inside per-user folders under "files":

  files/<username>/<Folder>/<filename>

PER-USER PASSWORD-PROTECTED FOLDERS (.mynasvault):
  When Personal Folder Vault is enabled for a user, their files
  are individually encrypted with AES-256-GCM using THAT user's
  personal password (wrapped in files/<username>/MYNAS_VAULT_KEY.json).
  Other family members cannot open your private folder on a laptop!

HOW TO OPEN YOUR FILES ON ANY WINDOWS, MAC, OR LINUX LAPTOP:
1. Double-click "OPEN_MY_FILES_OFFLINE.html" in any web browser
   (100% offline — no internet, no Raspberry Pi, no app install!).
2. Click "Select My Personal Folder" -> choose files/<your-username>
   -> enter YOUR personal password -> preview or save decrypted files.
3. Standard (unencrypted) files can also be opened directly in
   File Explorer / Finder inside the "files" folder.
4. Do NOT delete ".nas-system" or "MYNAS_VAULT_KEY.json" — they
   preserve your recovery metadata and personal vault key.
5. Always use "Safely Remove Hardware / Eject" before unplugging.

Last catalog sync: 2026-12-15T14:38:39.254Z
Total indexed files: 0 (0 password-encrypted)
