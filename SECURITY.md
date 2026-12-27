# Security policy

## Supported versions

Security fixes and signed releases are provided for the latest release line:

| Version | Supported |
| :--- | :--- |
| `0.9.x` | Yes |
| `< 0.9.0` | No |

## Reporting a vulnerability

Please do **not** open a public GitHub issue for security vulnerabilities. Report them privately through [GitHub Security Advisories](https://github.com/anhpt-udu-ptit/AetheriumLauncher/security/advisories/new) for `anhpt-udu-ptit/AetheriumLauncher`.

If a signed binary appears to violate the SignPath Foundation Code of Conduct, you may also report it to [support@signpath.io](mailto:support@signpath.io).

## Verifying release downloads

Before running an installer downloaded from [GitHub Releases](https://github.com/anhpt-udu-ptit/AetheriumLauncher/releases), you can verify both its SHA-256 checksum (against `SHA256SUMS.txt`) and its Windows Authenticode signature:

```powershell
# Verify SHA-256 checksum
Get-FileHash -Algorithm SHA256 .\Aetherium-Launcher-v0.9.10-windows-x64-setup.exe

# Verify Authenticode code signature (once signed releases are active)
Get-AuthenticodeSignature .\Aetherium-Launcher-v0.9.10-windows-x64-setup.exe | Format-List Status, SignerCertificate
```

## Maintainer security practices

- Multi-factor authentication (MFA) is required for GitHub and SignPath accounts with repository or signing access.
- Release binaries are compiled exclusively on GitHub-hosted `windows-latest` runners from public tagged commits via [`.github/workflows/release.yml`](.github/workflows/release.yml).
- Every production signing request requires manual approval.
- API keys or signing secrets are never committed to the repository.
