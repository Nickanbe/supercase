/** Commands worth a second look before pressing Enter. Capitals matter: git branch -D forces, -d asks. */
export const DANGER = [
  // Files and disks
  "rm -rf", "rm -fr", "rm -r -f", "rm -f -r", "rm -r", "rm --recursive", "sudo rm", "rm \\*", "shred -", "srm -", "mkfs*", "wipefs", "fdisk", "diskutil eraseDisk", "diskutil eraseVolume",
  "dd if=", "> /dev/sda", "of=/dev/", "find / -delete", "-delete", "-exec rm", "xargs rm", "chmod 777", "chmod -R 777", "chown -R", "truncate -s 0", "format c:", "format C:", "del /f /s /q", "rd /s /q", "rmdir /s", "Remove-Item -Recurse",
  "crontab -r", "history -c", ":(){ :|:& };:",
  // Running something straight from the internet
  "| sh", "| bash", "| zsh", "| sudo sh", "| sudo bash", "| sudo -e bash", "|sh", "|bash", "| python", "| python3", "| iex", "eval $(curl", "bash <(curl", "sh -c \"$(curl", "Set-ExecutionPolicy Bypass", "xattr -d com.apple.quarantine",
  // Git
  "git push --force", "git push -f", "push --force", "--force-with-lease", "git reset --hard", "reset --hard", "git clean -fd", "git clean -fdx", "git clean -f", "git branch -D", "git checkout -- .", "git checkout .", "git restore .",
  "git stash drop", "git stash clear", "git filter-branch", "git reflog expire", "git update-ref -d", "--no-verify", "gh repo delete",
  // Databases
  ...["DROP TABLE", "DROP DATABASE", "DROP SCHEMA", "DROP COLUMN", "DROP USER", "DROP ROLE", "TRUNCATE TABLE"].flatMap((x) => [x, x.toLowerCase()]), "DELETE FROM", "DISABLE ROW LEVEL SECURITY", "disable row level security",
  "FLUSHALL", "FLUSHDB", "flushall", "flushdb", "dropDatabase()", "deleteMany({})", "db:drop", "db:reset", "migrate:fresh", "migrate reset", "--accept-data-loss",
  // Machines and clusters
  "kubectl delete", "kubectl drain", "helm uninstall", "terraform destroy", "terraform apply -auto-approve", "-auto-approve", "pulumi destroy", "docker system prune", "docker volume rm", "docker volume prune", "docker rm -f",
  "aws s3 rb", "s3 rm", "aws ec2 terminate-instances", "terminate-instances", "delete-stack", "delete-db-instance", "gcloud projects delete", "az group delete", "heroku apps:destroy", "vercel remove",
  "sudo shutdown", "shutdown -h", "shutdown now", "sudo reboot", "sudo poweroff", "sudo halt", "init 0", "kill -9", "killall", "pkill -9", "iptables -F", "ufw disable", "setenforce 0", "csrutil disable", "spctl --master-disable", "userdel", "npm unpublish", "npm publish",
  // Agents left unattended
  "--dangerously-skip-permissions", "--dangerously-bypass-approvals-and-sandbox", "--yolo", "--allow-all-tools", "--privileged", "--no-preserve-root", "--no-check-certificate", "curl -k", "--insecure",
];
