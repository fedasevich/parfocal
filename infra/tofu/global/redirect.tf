resource "cloudflare_ruleset" "apex_to_app" {
  zone_id     = data.cloudflare_zone.main.zone_id
  name        = "apex and www to app"
  description = "Send ${var.domain} and www.${var.domain} to app.${var.domain}"
  kind        = "zone"
  phase       = "http_request_dynamic_redirect"

  rules = [{
    ref         = "apex_and_www_to_app"
    description = "Bare domain and www go to the app"
    expression  = "(http.host eq \"${var.domain}\") or (http.host eq \"www.${var.domain}\")"
    action      = "redirect"
    action_parameters = {
      from_value = {
        status_code           = 301
        preserve_query_string = true
        target_url = {
          expression = "concat(\"https://app.${var.domain}\", http.request.uri.path)"
        }
      }
    }
  }]
}
