# aisot publish (GitHub Action + GitLab template)

Publish AI provenance records to
[aisourceoftruth.com](https://aisourceoftruth.com) for build artifacts on
every release, through the public API (signed, idempotent; no private ingest
path exists).

## GitHub Actions

```yaml
- uses: aisourceoftruth/publish@v1
  with:
    paths: |
      dist/*.tar.gz
      report.md
    key-id: ${{ secrets.AISOT_KEY_ID }}
    private-jwk: ${{ secrets.AISOT_PRIVATE_JWK }}
    client-id: ${{ secrets.AISOT_CLIENT_ID }}
    client-secret: ${{ secrets.AISOT_CLIENT_SECRET }}
```

Each matched file is hashed (sha256), wrapped in a provenance record, signed
with your key ON the runner (the private JWK never leaves it), and POSTed
with an automatic Idempotency-Key: a re-run re-publishes nothing and returns
the same records. The `records` output is a JSON array of
`{ path, digest, url }`.

Get credentials once with `npx aisot init --id your-publisher` (the CLI
package is `aisot`; it writes `aisot.json` with the four values above), or
with `POST /v1/publishers`.

### Before `aisourceoftruth/publish` exists

The action folder stands alone, so you can carry a copy. From a checkout of
the source repo, write it into yours and point `uses:` at the path:

```sh
node scripts/mirror-action.mjs --out ../your-repo/.github/actions/aisot-publish
```

```yaml
- uses: ./.github/actions/aisot-publish
  with: # the same inputs as above
```

Or skip the action and run the CLI in a step: `npm install -g aisot`, then
`aisot publish <file>` with an `aisot.json` written from your secrets, as the
GitLab template below does.

## GitLab

See [gitlab-ci-template.yml](gitlab-ci-template.yml): an includable
`.aisot-publish` job that installs the `aisot` CLI and publishes each file in
`AISOT_PATHS` on tags. It also carries `.aisot-assess`, the dependency gate
of [aisourceoftruth/monitor](../monitor/README.md#dependency-gate-assess): it
fails a pipeline when a record listed in `aisot.depends` is `do_not_rely`, with
no token.

## Where this lives

The source is `packages/github-action` in
[RepoOps/aisourceoftruth](https://github.com/RepoOps/aisourceoftruth).
The action carries its own copy of `@aisourceoftruth/sdk` in `vendor/sdk.js`
and imports nothing outside its folder, so the folder is copied unchanged to
the `aisourceoftruth/publish` repo. In the source repo, `node scripts/build-action.mjs`
refreshes the copy and `node scripts/mirror-action.mjs --out <folder>` writes
the standalone tree. Re-run it after any SDK change (for example the
`rotateKey` and `recoverKey` calls) so the copy
matches.

## Roadmap (v1.1, spec/sdk.md)

Keyless signing via CI OIDC identity (the Sigstore/cosign pattern): the
workflow proves itself as the signer, zero key management.
