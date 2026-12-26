# Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).

## Team roles

- **Committers and reviewers**: [anhpt-udu-ptit](https://github.com/anhpt-udu-ptit) (Repository Maintainer)
- **Approvers**: [anhpt-udu-ptit](https://github.com/anhpt-udu-ptit) (Repository Owner)

All team members with repository or SignPath access use multi-factor authentication (MFA). Every release signing request requires manual approval by an Approver before signing.

## Signing scope and build integrity

- Only first-party binaries built directly from public, tagged source code in [anhpt-udu-ptit/AetheriumLauncher](https://github.com/anhpt-udu-ptit/AetheriumLauncher) on GitHub-hosted `windows-latest` runners via [`.github/workflows/release.yml`](.github/workflows/release.yml) are signed:
  - `mc-launcher.exe`
  - `Aetherium-Launcher-*-windows-x64-setup.exe`
  - `Aetherium-Launcher-*-windows-x64.msi`
- Signed binaries enforce consistent Windows PE metadata (`ProductName = "Aetherium Launcher"` and matching `ProductVersion` across each release).
- Third-party or upstream binaries are **not** re-signed with the project's SignPath certificate.
- Aetherium Launcher is licensed under the MIT License ([LICENSE](LICENSE)) and contains no malware, adware, potentially unwanted programs (PUPs), or closed-source proprietary components.

## Privacy policy

This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it.

See the full privacy policy at [PRIVACY.md](PRIVACY.md).

## Security and abuse reporting

- For security vulnerabilities and release verification instructions, see [SECURITY.md](SECURITY.md).
- To report a violation of the SignPath Foundation Code of Conduct (such as malware or PUPs) in any file signed with a SignPath Foundation certificate, contact [support@signpath.io](mailto:support@signpath.io) with concise details and evidence.
