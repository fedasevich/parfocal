package static_test

import data.static
import rego.v1

backend(root) := {"terraform": [{
	"required_providers": [{"cloudflare": {"source": "cloudflare/cloudflare", "version": "~> 5.27"}}],
	"backend": {"s3": [{"bucket": "parfocal-tfstate", "key": sprintf("%s.tfstate", [root]), "use_lockfile": true}]},
	"encryption": [{"state": [{"enforced": true}], "plan": [{"enforced": true}]}],
}]}

environment(root) := {"module": {"environment": [{
	"name": root,
	"origin": sprintf("https://%s.parfocal.eu", [root]),
	"dev_mode": false,
}]}}

zone := {"locals": [
	{"zone_settings": {
		"always_use_https": "on",
		"min_tls_version": "1.2",
		"tls_1_3": "on",
		"ssl": "strict",
	}},
	{"strict_transport_security": {
		"enabled": true,
		"max_age": 31536000,
		"include_subdomains": true,
		"preload": false,
		"nosniff": true,
	}},
]}

abort_rule := {
	"id": "abort-incomplete-uploads",
	"conditions": {"prefix": "t/"},
	"abort_multipart_uploads_transition": {"condition": {"type": "Age", "max_age": 86400}},
}

tier_rule := object.union(abort_rule, {
	"id": "tier-old-tenant-objects",
	"storage_class_transitions": [{
		"condition": {"type": "Age", "max_age": 7776000},
		"storage_class": "InfrequentAccess",
	}],
})

bucket_only := {"resource": {"cloudflare_r2_bucket": {"slides": [{"lifecycle": [{"prevent_destroy": true}]}]}}}

lifecycle(rule) := json.patch(bucket_only, [{
	"op": "add",
	"path": "/resource/cloudflare_r2_bucket_lifecycle",
	"value": {"uploads": [{"rules": [rule]}]},
}])

lock_rule := {
	"id": "keep-tenant-objects",
	"enabled": true,
	"prefix": "t/",
	"condition": {"type": "Age", "max_age_seconds": "${var.locked_days * 86400}"},
}

locked(contents, rule) := json.patch(contents, [{
	"op": "add",
	"path": "/resource/cloudflare_r2_bucket_lock",
	"value": {"recovery": [{"rules": [rule]}]},
}])

bucket := locked(lifecycle(abort_rule), lock_rule)

good := [
	{"path": "global/versions.tf", "contents": backend("global")},
	{"path": "global/zone.tf", "contents": zone},
	{"path": "dev/versions.tf", "contents": backend("dev")},
	{"path": "dev/main.tf", "contents": {"module": {"environment": [{"name": "dev", "origin": "http://localhost:5173", "dev_mode": true}]}}},
	{"path": "staging/versions.tf", "contents": backend("staging")},
	{"path": "staging/main.tf", "contents": environment("staging")},
	{"path": "prod/versions.tf", "contents": backend("prod")},
	{"path": "prod/main.tf", "contents": environment("prod")},
	{"path": "modules/environment/main.tf", "contents": bucket},
]

with_file(path, contents) := array.concat([file | some file in good; file.path != path], [{"path": path, "contents": contents}])

denied(files, fragment) if {
	some msg in static.deny with input as files
	contains(msg, fragment)
}

test_good_layout_passes if {
	count(static.deny) == 0 with input as good
}

test_paid_resource_type_fails if {
	files := with_file("staging/extra.tf", {"resource": {"cloudflare_workers_kv_namespace": {"cache": [{}]}}})
	denied(files, "not on the free resource list")
}

test_redirect_ruleset_passes if {
	files := with_file("global/redirect.tf", {"resource": {"cloudflare_ruleset": {"apex": [{"phase": "http_request_dynamic_redirect"}]}}})
	count(static.deny) == 0 with input as files
}

test_other_ruleset_fails if {
	files := with_file("global/limits.tf", {"resource": {"cloudflare_ruleset": {"limits": [{"phase": "http_ratelimit"}]}}})
	denied(files, "not on the free resource list")
}

test_ruleset_without_phase_fails if {
	files := with_file("global/limits.tf", {"resource": {"cloudflare_ruleset": {"limits": [{}]}}})
	denied(files, "not on the free resource list")
}

test_bucket_without_prevent_destroy_fails if {
	files := with_file("modules/environment/main.tf", {"resource": {"cloudflare_r2_bucket": {"slides": [{}]}}})
	denied(files, "must set prevent_destroy")
}

test_shared_state_key_fails if {
	files := with_file("prod/versions.tf", backend("staging"))
	denied(files, "root prod must keep its state")
}

test_unenforced_state_encryption_fails if {
	contents := json.patch(backend("prod"), [{"op": "replace", "path": "/terraform/0/encryption/0/state/0/enforced", "value": false}])
	denied(with_file("prod/versions.tf", contents), "root prod must enforce state encryption")
}

test_missing_plan_encryption_fails if {
	contents := json.patch(backend("staging"), [{"op": "remove", "path": "/terraform/0/encryption/0/plan"}])
	denied(with_file("staging/versions.tf", contents), "root staging must enforce plan encryption")
}

test_unknown_provider_source_fails if {
	contents := json.patch(backend("dev"), [{"op": "replace", "path": "/terraform/0/required_providers/0/cloudflare/source", "value": "someone/cloudflare"}])
	denied(with_file("dev/versions.tf", contents), "allowed sources")
}

test_app_hostname_record_fails if {
	files := with_file("global/dns.tf", {"resource": {"cloudflare_dns_record": {"staging": [{"name": "staging"}]}}})
	denied(files, "Wrangler owns")
}

test_dev_mode_in_prod_fails if {
	contents := {"module": {"environment": [{"name": "prod", "origin": "https://app.parfocal.eu", "dev_mode": true}]}}
	denied(with_file("prod/main.tf", contents), "dev_mode off")
}

test_plain_http_origin_in_staging_fails if {
	contents := {"module": {"environment": [{"name": "staging", "origin": "http://staging.parfocal.eu", "dev_mode": false}]}}
	denied(with_file("staging/main.tf", contents), "https origin")
}

test_wrong_environment_name_fails if {
	denied(with_file("staging/main.tf", environment("prod")), "must name its environment staging")
}

test_weak_tls_zone_setting_fails if {
	contents := json.patch(zone, [{"op": "replace", "path": "/locals/0/zone_settings/ssl", "value": "flexible"}])
	denied(with_file("global/zone.tf", contents), "zone setting ssl")
}

test_old_tls_minimum_fails if {
	contents := json.patch(zone, [{"op": "replace", "path": "/locals/0/zone_settings/min_tls_version", "value": "1.0"}])
	denied(with_file("global/zone.tf", contents), "zone setting min_tls_version")
}

test_missing_hsts_fails if {
	contents := json.patch(zone, [{"op": "remove", "path": "/locals/1"}])
	denied(with_file("global/zone.tf", contents), "zone HSTS")
}

test_short_hsts_fails if {
	contents := json.patch(zone, [{"op": "replace", "path": "/locals/1/strict_transport_security/max_age", "value": 86400}])
	denied(with_file("global/zone.tf", contents), "zone HSTS")
}

test_hsts_without_subdomains_fails if {
	contents := json.patch(zone, [{"op": "replace", "path": "/locals/1/strict_transport_security/include_subdomains", "value": false}])
	denied(with_file("global/zone.tf", contents), "zone HSTS")
}

in_module(contents) := with_file("modules/environment/main.tf", contents)

test_storage_class_transition_fails if {
	denied(in_module(locked(lifecycle(tier_rule), lock_rule)), "moves objects to another storage class")
}

test_infrequent_access_bucket_fails if {
	contents := json.patch(bucket, [{"op": "add", "path": "/resource/cloudflare_r2_bucket/slides/0/storage_class", "value": "InfrequentAccess"}])
	denied(in_module(contents), "must keep the Standard storage class")
}

test_standard_bucket_passes if {
	contents := json.patch(bucket, [{"op": "add", "path": "/resource/cloudflare_r2_bucket/slides/0/storage_class", "value": "Standard"}])
	count(static.deny) == 0 with input as in_module(contents)
}

test_delete_transition_fails if {
	rule := object.union(abort_rule, {"delete_objects_transition": {"condition": {"type": "Age", "max_age": 86400}}})
	denied(in_module(lifecycle(rule)), "deletes objects")
}

test_empty_lifecycle_prefix_fails if {
	rule := object.union(abort_rule, {"conditions": {"prefix": ""}})
	denied(in_module(lifecycle(rule)), "must keep the prefix t/")
}

test_fixtures_lifecycle_prefix_fails if {
	rule := object.union(abort_rule, {"conditions": {"prefix": "fixtures/"}})
	denied(in_module(lifecycle(rule)), "must keep the prefix t/")
}

test_missing_bucket_lock_fails if {
	denied(in_module(lifecycle(abort_rule)), "must keep an enabled R2 bucket lock")
}

test_bucket_lock_switched_by_its_variable_passes if {
	rule := object.union(lock_rule, {"enabled": "${var.lock_tenant_objects}"})
	not denied(in_module(locked(lifecycle(abort_rule), rule)), "must keep an enabled R2 bucket lock")
}

test_disabled_bucket_lock_fails if {
	rule := object.union(lock_rule, {"enabled": false})
	denied(in_module(locked(lifecycle(abort_rule), rule)), "must keep an enabled R2 bucket lock")
}

test_bucket_lock_on_another_prefix_fails if {
	rule := object.union(lock_rule, {"prefix": "fixtures/"})
	denied(in_module(locked(lifecycle(abort_rule), rule)), "must keep an enabled R2 bucket lock")
}
