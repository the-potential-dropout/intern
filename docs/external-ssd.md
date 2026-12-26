# Run Intern and its models from an external SSD

Local models are big. If your main drive is filling up, you can keep Intern and its models on an external SSD and let your computer do the work.

This guide uses `D:\AI` as the example folder. Replace it with your own.

## Before you start

- **Use an SSD, on a fast USB port.** Models are read from the drive every time they load, so a slow drive means slow loads.
- **Check the write speed first.** Copy one large file to the drive and watch the speed in File Explorer. If it stays at a few MB/s, fix that before you move anything.
- **The drive must be connected before you open Intern, Ollama or LM Studio.** Ollama starts with Windows, so plug the drive in before you sign in.
- **Keep the drive letter the same.** The settings below store the full path. You can fix the letter in Windows' **Disk Management**.
- **Anyone with the drive can read what's on it.** exFAT, the format many external drives come with, has no file permissions. Your Intern folder holds your chats, so consider encrypting the drive (for example with BitLocker).

## 1. Close everything

Quit Intern, LM Studio and Ollama. Ollama also runs in the system tray: right-click its icon and choose **Quit**.

## 2. Copy, don't move

Copy first and delete the originals only after everything works. In PowerShell:

```powershell
robocopy "$HOME\.ollama\models" "D:\AI\ollama-models" /E /J
robocopy "$HOME\.lmstudio\models" "D:\AI\lmstudio-models" /E /J
robocopy "C:\path\to\Intern" "D:\AI\Intern" /E /J
```

Skip the lines for apps you don't use. For `C:\path\to\Intern`, use the folder that contains `Intern.exe`. The installer puts it in `%LOCALAPPDATA%\Programs\Intern`.

Run one copy at a time. Several at once can slow an external drive to a crawl.

**If you use Loyal 6GB,** copy that too:

```powershell
robocopy "$HOME\loyal-6gb" "D:\AI\loyal-6gb" /E /J
```

### Check the copy

This compares every file's contents and lists any that are missing or different. Run it for each folder you copied. No output means everything matches.

```powershell
$from = "$HOME\.ollama\models"; $to = "D:\AI\ollama-models"
Get-ChildItem $from -Recurse -File -Force | ForEach-Object {
  $copy = $to + $_.FullName.Substring($from.Length)
  if (-not (Test-Path -LiteralPath $copy) -or
      (Get-FileHash -LiteralPath $_.FullName).Hash -ne (Get-FileHash -LiteralPath $copy).Hash) { $_.FullName }
}
```

## 3. Point the apps at the SSD

| App | What to change |
|---|---|
| **Ollama** | In the Ollama app's **Settings**, set the **model location** to `D:\AI\ollama-models`. Also set the `OLLAMA_MODELS` environment variable (below), which Intern's **Models** page uses to work out how much space your models take. |
| **LM Studio** | Set its **models folder** to `D:\AI\lmstudio-models`. |
| **Intern** | Nothing. It keeps its chats, settings and image generator next to `Intern.exe`, so it works from wherever you put it. |
| **Loyal 6GB** | With Intern closed, add `"loyalDir": "D:\\AI\\loyal-6gb"` to `intern-settings.json`, next to `Intern.exe`. Use double backslashes. |

```powershell
[Environment]::SetEnvironmentVariable('OLLAMA_MODELS', 'D:\AI\ollama-models', 'User')
```

Intern's **Models** page looks for LM Studio's models in their usual folder, so it may show them as taking no space after the move. That only affects the size shown; the models still work.

**Don't rely on folder links for the model folders.** Replacing `.ollama` or `.lmstudio` with a junction (`mklink /J`) looks like it works, but in our testing with Ollama 0.40 and LM Studio 0.4, both opened normally and then didn't list the models. Setting the real path fixed it.

## 4. Open Intern from the SSD

Run `D:\AI\Intern\Intern.exe`, then update your shortcuts: right-click `Intern.exe` → **Show more options** → **Send to → Desktop (create shortcut)**. Old shortcuts still open the copy on your main drive.

## 5. Test, then free up space

1. Open the model menu in Intern. Your Ollama and LM Studio models should all be there.
2. Send a message with the model you use most. The first load can take a minute or more.
3. Check that your old chats are in the sidebar.

Use it like this for a few days before you delete the originals. After that, the SSD holds your only copy, so back up your `chats` folder somewhere else. Models can be downloaded again, but chats can't.

## Troubleshooting

| Problem | Try this |
|---|---|
| **No models in Ollama or LM Studio** | Check that the drive is connected and has the same letter, then restart the app. Make sure the model setting is the real path on the SSD, not a link. |
| **`OLLAMA_MODELS` seems to be ignored** | The location saved in the Ollama app's settings wins. Change it there. |
| **Intern says "Can't reach Ollama"** | Connect the drive, open Ollama, then click **Retry**. |
| **Very slow copies or loads** | Try another USB port without a hub, let the drive cool down, and run **Defragment and Optimize Drives** on it. Check the maker's app for health warnings. |
| **Git says "dubious ownership"** (if you build from source) | exFAT doesn't record who owns files. Trust just that folder: `git config --global --add safe.directory "D:/AI/Intern"` |
