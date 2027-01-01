# Rethink LG (local)

- Build a separate Home Assistant app from a reviewed Git commit. The community app stays unchanged.
- Use Node.js 20.1+, Git and tar. Run in the packaging repository with an existing output directory outside Git.
- The example builds the reviewed upstream base. Replace its hash with your reviewed commit for the patched build. Use v0.1.6 to compare with the packaged release.

```sh
out=$(mktemp -d)
node scripts/package-local.mjs ../rethink 188822c373ba319789416618ec2be0c0adba0203 "$out"
echo "$out/rethink_lg"
```

- The generator exports committed runtime sources from v0.1.6 or a descendant. Local edits, ignored data, tests and Git metadata stay out. Changes to build inputs or bundled defaults require a packaging review. The version suffix identifies the core commit.
- To run the packaging tests, keep the core clone at `../rethink` or set `RETHINK_CORE`. Run `node --experimental-test-coverage --test tests/*.test.mjs`.
- For an installation trial, copy the complete generated folder including hidden files to `/addons/rethink_lg`. Reload local apps and install **Rethink LG (local)**. Supervisor builds on the host. Start on boot and published ports default to off.
- Installation creates a separate app identity and storage. Existing options and device state do not carry over automatically. Back up the original app, options, mappings and persistent data before a cutover. Keep private data out of source, images and pull requests.
- Leave the trial stopped until the original is stopped, its auto-start disabled and the trial's identity and port mappings verified. Even with host ports off, starting the app can publish to the same MQTT broker. Do not run both against one broker. No router, DNS or OIG changes are part of this package.
- To update the local app, generate a fresh bundle, back up the installed app and replace only the source directory at `/addons/rethink_lg`. Keep the same slug and leave the separate persistent directory untouched. Select **Check for updates** in the app store, then **Rebuild** on the app page. Verify the displayed revision, settings and mappings. [Home Assistant testing guide](https://contributors.home-assistant.io/apps/guides/testing/).
- To roll back, stop the trial, start the original app, restore its prior auto-start setting and verify MQTT status and controls.
