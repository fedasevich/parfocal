# Result: TLS rescan of every public host and a config scan of the OpenTofu roots

- Date: 2026-12-13
- Backlog: SEC-002 (encryption in transit and at rest)
- Kind: baseline
- Commit: 64ff3bda, with zone HSTS still not applied
- Environment: Qualys SSL Labs public API v3 (engine 2.4.3, criteria 2009q) and trivy 0.77.0 and checkov 3.4.15, all run from the owner's Mac
- Data: none, the scans read only public TLS handshakes, response headers and the committed `.tf` files

## Question

Does every public endpoint serve only TLS 1.2 or later and score at least A, and does an off-the-shelf config scanner pass over `infra/tofu`?

## Method

SSL Labs: `GET https://api.ssllabs.com/api/v3/analyze?host=HOST&startNew=on&all=done`, then polled every 20 seconds until `READY`. The hosts are the proxied web names in the zone (`app.parfocal.eu`, the apex and `www`, read from the Cloudflare DNS API), the Modal API origin and the Zitadel instance. The Worker tile gateway is `app.parfocal.eu` itself. No R2 bucket has a custom domain, so presigned URLs go to Cloudflare's shared `r2.cloudflarestorage.com` host, which is not ours to scan. `autoconfig.parfocal.eu` (a proxied CNAME to the registrar) got only a curl check: `--tls-max 1.1` refused, TLS 1.2 accepted.

Config scan: `trivy config --exit-code 1 --severity LOW,MEDIUM,HIGH,CRITICAL ROOT` for each of `global`, `dev`, `staging` and `prod`, and `checkov -d infra/tofu --framework terraform`.

Zone state: Cloudflare settings API for `security_header`, `min_tls_version`, `ssl` and `always_use_https`, and `tofu plan` of the global root (a read).

## Results

| Host | Endpoints | Grade | Protocols | HSTS | Certificate |
| --- | --- | --- | --- | --- | --- |
| `app.parfocal.eu` (app, API proxy, tile gateway) | 4 | A+ on all | TLS 1.2, TLS 1.3 | `max-age=31536000; includeSubDomains`, from the edge Worker | RSA 2048, Google Trust Services WR1 |
| `parfocal.eu` | 4 | A on all | TLS 1.2, TLS 1.3 | absent | RSA 2048, Google Trust Services WR1 |
| `www.parfocal.eu` | 4 | A on all | TLS 1.2, TLS 1.3 | absent | EC 256, Let's Encrypt YE2 |
| `fedasevich--parfocal-api-web-eu.eu-west.modal.run` (API origin) | 3 | A+ on all | TLS 1.2, TLS 1.3 | `max-age=63072000`, from Modal | EC 256, Let's Encrypt YE1 |
| `parfocal-iqcyh5.eu1.zitadel.cloud` (sign-in) | 2 | A+ on all | TLS 1.2, TLS 1.3 | `max-age=63072000; includeSubDomains; preload`, from Zitadel | RSA 2048, Google Trust Services WR3 |

No endpoint had SSL Labs warnings.

| Check | Outcome |
| --- | --- |
| trivy config, each of 4 roots | 0 misconfigurations, exit 0. 51 checks counted as passed per root, none of them about Cloudflare or Zitadel |
| checkov | ran no checks, it has no Cloudflare or Zitadel policies |
| Zone settings | `min_tls_version` 1.2, `ssl` strict, `always_use_https` on, `security_header` HSTS disabled with max age 0 |
| `tofu plan` global | 1 to add (`cloudflare_zone_setting.hsts`, one year, subdomains, nosniff, no preload), 0 to change, 0 to destroy |

The apex and `www` answer HTTP 526 (invalid origin certificate): both are proxied A records to the registrar's host `62.109.151.80`, and `ssl = strict` refuses its certificate.

## Interpretation

Every public host scores at least A and none accepts TLS 1.1 or older, which meets the SEC-002 bar. The apex and `www` miss A+ only for HSTS, because zone HSTS is committed but still not applied. The plan is additive, so applying it should add HSTS to every proxied name (an expectation, not measured). Neither scanner has rules for the providers this project uses, so the real config test stays the conftest policy in `policy.sh static`, and trivy is added to the infra workflow as a generic second check that will catch any future AWS-shaped or generic misconfiguration.

## Follow-ups

- Apply the global root to turn on zone HSTS, then rescan the apex and `www`.
- The apex and `www` serve a 526 error page. Either point them at the app or a landing page, or drop the registrar records.
