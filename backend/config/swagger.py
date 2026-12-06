import json
from django.http import HttpResponse, JsonResponse
from django.views import View

SWAGGER_UI_HTML = """<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>ResQLink API - Interactive Swagger Docs</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5.11.0/swagger-ui.css" />
  <style>
    body { margin: 0; background: #fafafa; font-family: sans-serif; }
    .topbar { background-color: #1e293b !important; }
    .topbar .download-url-wrapper { display: none !important; }
    .header-banner { background: #0f172a; color: white; padding: 12px 24px; display: flex; align-items: center; justify-content: space-between; }
    .header-banner h1 { margin: 0; font-size: 20px; font-weight: 700; color: #38bdf8; }
    .header-banner span { font-size: 13px; color: #94a3b8; }
  </style>
</head>
<body>
<div class="header-banner">
  <h1>🚨 ResQLink Emergency Response API</h1>
  <span>Week 1: Authentication & Emergency Reporting</span>
</div>
<div id="swagger-ui"></div>
<script src="https://unpkg.com/swagger-ui-dist@5.11.0/swagger-ui-bundle.js" charset="UTF-8"></script>
<script src="https://unpkg.com/swagger-ui-dist@5.11.0/swagger-ui-standalone-preset.js" charset="UTF-8"></script>
<script>
window.onload = function() {
  window.ui = SwaggerUIBundle({
    url: "/api/schema/",
    dom_id: '#swagger-ui',
    deepLinking: true,
    presets: [
      SwaggerUIBundle.presets.apis,
      SwaggerUIStandalonePreset
    ],
    plugins: [
      SwaggerUIBundle.plugins.DownloadUrl
    ],
    layout: "StandaloneLayout",
    persistAuthorization: true
  });
};
</script>
</body>
</html>
"""

REDOC_HTML = """<!DOCTYPE html>
<html>
  <head>
    <title>ResQLink API Reference (ReDoc)</title>
    <meta charset="utf-8"/>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <link href="https://fonts.googleapis.com/css?family=Montserrat:300,400,700|Roboto:300,400,700" rel="stylesheet">
    <style>body { margin: 0; padding: 0; }</style>
  </head>
  <body>
    <redoc spec-url='/api/schema/'></redoc>
    <script src="https://cdn.redoc.ly/redoc/latest/bundles/redoc.standalone.js"> </script>
  </body>
</html>
"""

OPENAPI_SPEC = {
    "openapi": "3.0.3",
    "info": {
        "title": "ResQLink Emergency Response Platform API",
        "description": "API documentation for ResQLink Week 1: User Authentication, Citizen & Guest Emergency Reporting, and Secure Emergency Tracking.",
        "version": "1.0.0"
    },
    "servers": [
        {"url": "http://127.0.0.1:8000", "description": "Local Development Server"},
        {"url": "http://localhost:8000", "description": "Localhost Docker/Direct"}
    ],
    "components": {
        "securitySchemes": {
            "BearerAuth": {
                "type": "http",
                "scheme": "bearer",
                "bearerFormat": "JWT",
                "description": "Enter the JWT access token obtained from /api/accounts/login/"
            }
        },
        "schemas": {
            "CitizenRegistration": {
                "type": "object",
                "required": ["username", "email", "password", "confirm_password"],
                "properties": {
                    "username": {"type": "string", "example": "rahul_citizen"},
                    "email": {"type": "string", "format": "email", "example": "rahul@example.com"},
                    "password": {"type": "string", "format": "password", "minLength": 8, "example": "SecurePass123!"},
                    "confirm_password": {"type": "string", "format": "password", "example": "SecurePass123!"},
                    "first_name": {"type": "string", "example": "Rahul"},
                    "last_name": {"type": "string", "example": "Nair"},
                    "phone_number": {"type": "string", "example": "+919876543210"},
                    "address": {"type": "string", "example": "House 12, MG Road"},
                    "city": {"type": "string", "example": "Kochi"},
                    "emergency_contact_name": {"type": "string", "example": "Anil Nair"},
                    "emergency_contact_phone": {"type": "string", "example": "+919876543299"}
                }
            },
            "VolunteerRegistration": {
                "type": "object",
                "required": ["username", "email", "password", "confirm_password", "phone_number", "skills"],
                "properties": {
                    "username": {"type": "string", "example": "vineeth_rescue"},
                    "email": {"type": "string", "format": "email", "example": "vineeth@example.com"},
                    "password": {"type": "string", "format": "password", "minLength": 8, "example": "VolunteerPass123!"},
                    "confirm_password": {"type": "string", "format": "password", "example": "VolunteerPass123!"},
                    "first_name": {"type": "string", "example": "Vineeth"},
                    "last_name": {"type": "string", "example": "S"},
                    "phone_number": {"type": "string", "example": "+919847001122"},
                    "city": {"type": "string", "example": "Aluva"},
                    "skills": {"type": "string", "example": "Water Rescue, First Aid, Swimming"},
                    "vehicle_type": {"type": "string", "example": "Boat, 4x4 Jeep"},
                    "experience_notes": {"type": "string", "example": "Active in 2018 Kerala flood rescue operations."}
                }
            },
            "VerifyEmailOTP": {
                "type": "object",
                "required": ["email", "otp"],
                "properties": {
                    "email": {"type": "string", "format": "email", "example": "rahul@example.com"},
                    "otp": {"type": "string", "example": "123456"}
                }
            },
            "ResendOTP": {
                "type": "object",
                "required": ["email"],
                "properties": {
                    "email": {"type": "string", "format": "email", "example": "rahul@example.com"},
                    "purpose": {"type": "string", "enum": ["REGISTRATION", "PASSWORD_RESET"], "example": "REGISTRATION"}
                }
            },
            "ForgotPasswordRequest": {
                "type": "object",
                "required": ["email"],
                "properties": {
                    "email": {"type": "string", "format": "email", "example": "rahul@example.com"}
                }
            },
            "ResetPasswordWithOTP": {
                "type": "object",
                "required": ["email", "otp", "new_password", "confirm_password"],
                "properties": {
                    "email": {"type": "string", "format": "email", "example": "rahul@example.com"},
                    "otp": {"type": "string", "example": "123456"},
                    "new_password": {"type": "string", "format": "password", "minLength": 8, "example": "NewSecurePass123!"},
                    "confirm_password": {"type": "string", "format": "password", "example": "NewSecurePass123!"}
                }
            },
            "UserLogin": {
                "type": "object",
                "required": ["username", "password"],
                "properties": {
                    "username": {"type": "string", "example": "rahul_citizen"},
                    "password": {"type": "string", "format": "password", "example": "SecurePass123!"}
                }
            },
            "TokenRefresh": {
                "type": "object",
                "required": ["refresh"],
                "properties": {
                    "refresh": {"type": "string", "description": "JWT refresh token"}
                }
            },
            "CitizenEmergencyReport": {
                "type": "object",
                "required": ["title", "description", "emergency_type", "severity", "address"],
                "properties": {
                    "title": {"type": "string", "example": "Severe Flooding near Aluva Market"},
                    "description": {"type": "string", "example": "Water level rising rapidly inside residential houses. 4 families trapped."},
                    "emergency_type": {
                        "type": "string",
                        "enum": ["MEDICAL", "FLOOD_RESCUE", "FOOD_WATER", "SHELTER_SUPPLIES", "FIRE", "ACCIDENT", "OTHER"],
                        "example": "FLOOD_RESCUE"
                    },
                    "severity": {
                        "type": "string",
                        "enum": ["LOW", "MEDIUM", "HIGH", "CRITICAL"],
                        "example": "HIGH"
                    },
                    "latitude": {"type": "number", "format": "float", "example": 10.1076},
                    "longitude": {"type": "number", "format": "float", "example": 76.3516},
                    "address": {"type": "string", "example": "Market Road, Aluva, Ernakulam, Kerala"},
                    "landmark": {"type": "string", "example": "Near St. Dominic Church"},
                    "affected_people_count": {"type": "integer", "example": 12},
                    "requires_ambulance": {"type": "boolean", "example": False},
                    "requires_fire_service": {"type": "boolean", "example": True},
                    "requires_police": {"type": "boolean", "example": False}
                }
            },
            "GuestEmergencyReport": {
                "type": "object",
                "required": ["reporter_name", "reporter_phone", "title", "description", "emergency_type", "severity", "address"],
                "properties": {
                    "reporter_name": {"type": "string", "example": "Biju Kumar"},
                    "reporter_phone": {"type": "string", "example": "+919447012345"},
                    "title": {"type": "string", "example": "Road accident on NH 66"},
                    "description": {"type": "string", "example": "Two-wheeler collided with a car. Rider is injured on road."},
                    "emergency_type": {
                        "type": "string",
                        "enum": ["MEDICAL", "FIRE", "FLOOD", "ACCIDENT", "RESCUE", "OTHER"],
                        "example": "ACCIDENT"
                    },
                    "severity": {
                        "type": "string",
                        "enum": ["LOW", "MEDIUM", "HIGH", "CRITICAL"],
                        "example": "CRITICAL"
                    },
                    "latitude": {"type": "number", "format": "float", "example": 9.9312},
                    "longitude": {"type": "number", "format": "float", "example": 76.2673},
                    "address": {"type": "string", "example": "Near Edappally Toll, Kochi"},
                    "landmark": {"type": "string", "example": "Opposite Metro Pillar 340"},
                    "affected_people_count": {"type": "integer", "example": 1},
                    "requires_ambulance": {"type": "boolean", "example": True},
                    "requires_fire_service": {"type": "boolean", "example": False},
                    "requires_police": {"type": "boolean", "example": True}
                }
            },
            "GuestTrackQuery": {
                "type": "object",
                "required": ["tracking_id", "token"],
                "properties": {
                    "tracking_id": {"type": "string", "example": "EMG-20261127-ABC123"},
                    "token": {"type": "string", "example": "u8Z...secure_random_token..."}
                }
            }
        }
    },
    "paths": {
        "/api/accounts/register/citizen/": {
            "post": {
                "tags": ["Authentication - Citizen"],
                "summary": "Citizen Registration (Tier 01)",
                "description": "Registers a new Citizen with email, username, phone and password.",
                "requestBody": {
                    "required": True,
                    "content": {"application/json": {"schema": {"$ref": "#/components/schemas/CitizenRegistration"}}}
                },
                "responses": {
                    "201": {"description": "Citizen registration successful"},
                    "400": {"description": "Validation error"}
                }
            }
        },
        "/api/accounts/register/volunteer/": {
            "post": {
                "tags": ["Authentication - Volunteer"],
                "summary": "Volunteer Registration (Tier 02 - Active Ops)",
                "description": "Registers a volunteer with skills (Medical, Water rescue, etc.), vehicle details, and emergency experience.",
                "requestBody": {
                    "required": True,
                    "content": {"application/json": {"schema": {"$ref": "#/components/schemas/VolunteerRegistration"}}}
                },
                "responses": {
                    "201": {"description": "Volunteer registered, status pending admin verification"},
                    "400": {"description": "Validation error"}
                }
            }
        },
        "/api/accounts/admin/volunteers/": {
            "get": {
                "tags": ["Superuser / Admin"],
                "summary": "List Volunteers for Verification",
                "description": "Admin review of registered volunteers. Filter by ?status=pending or ?status=verified.",
                "security": [{"BearerAuth": []}],
                "responses": {
                    "200": {"description": "Volunteers list"},
                    "403": {"description": "Admin role required"}
                }
            }
        },
        "/api/accounts/admin/volunteers/{id}/verify/": {
            "post": {
                "tags": ["Superuser / Admin"],
                "summary": "Verify and Approve Volunteer",
                "description": "Admin verifies a volunteer, granting them active response permissions.",
                "security": [{"BearerAuth": []}],
                "parameters": [
                    {"name": "id", "in": "path", "required": True, "schema": {"type": "string", "format": "uuid"}}
                ],
                "responses": {
                    "200": {"description": "Volunteer verified successfully"},
                    "403": {"description": "Admin role required"}
                }
            }
        },
        "/api/accounts/admin/stats/": {
            "get": {
                "tags": ["Superuser / Admin"],
                "summary": "System Overview Metrics",
                "description": "Returns counts of citizens, active/pending volunteers, and emergency incidents.",
                "security": [{"BearerAuth": []}],
                "responses": {
                    "200": {"description": "System statistics"},
                    "403": {"description": "Admin role required"}
                }
            }
        },
        "/api/accounts/verify-email-otp/": {
            "post": {
                "tags": ["Email OTP Verification"],
                "summary": "Verify Registration OTP",
                "description": "Validates 6-digit email OTP and returns access & refresh tokens.",
                "requestBody": {
                    "required": True,
                    "content": {"application/json": {"schema": {"$ref": "#/components/schemas/VerifyEmailOTP"}}}
                },
                "responses": {
                    "200": {"description": "Email verified, tokens returned"},
                    "400": {"description": "Invalid or expired OTP"}
                }
            }
        },
        "/api/accounts/resend-otp/": {
            "post": {
                "tags": ["Email OTP Verification"],
                "summary": "Resend 6-Digit OTP",
                "description": "Sends a fresh 6-digit OTP code to user's email.",
                "requestBody": {
                    "required": True,
                    "content": {"application/json": {"schema": {"$ref": "#/components/schemas/ResendOTP"}}}
                },
                "responses": {
                    "200": {"description": "OTP resent"}
                }
            }
        },
        "/api/accounts/forgot-password/": {
            "post": {
                "tags": ["Password Reset"],
                "summary": "Request Password Reset OTP",
                "description": "Sends a 6-digit password reset OTP to user's email.",
                "requestBody": {
                    "required": True,
                    "content": {"application/json": {"schema": {"$ref": "#/components/schemas/ForgotPasswordRequest"}}}
                },
                "responses": {
                    "200": {"description": "Reset OTP sent if account exists"}
                }
            }
        },
        "/api/accounts/reset-password/": {
            "post": {
                "tags": ["Password Reset"],
                "summary": "Reset Password with OTP",
                "description": "Sets a new password after verifying the 6-digit OTP.",
                "requestBody": {
                    "required": True,
                    "content": {"application/json": {"schema": {"$ref": "#/components/schemas/ResetPasswordWithOTP"}}}
                },
                "responses": {
                    "200": {"description": "Password reset successfully"},
                    "400": {"description": "Invalid OTP or validation error"}
                }
            }
        },
        "/api/accounts/google/": {
            "post": {
                "tags": ["Authentication"],
                "summary": "Google OAuth Sign-in for Citizens",
                "description": "Send the OAuth access token from Google's sign-in popup. The server verifies it with Google (issued for our client id, email verified) and signs in or registers the Citizen. Admin accounts cannot use Google sign-in.",
                "requestBody": {
                    "required": True,
                    "content": {"application/json": {"schema": {
                        "type": "object",
                        "required": ["access_token"],
                        "properties": {
                            "access_token": {"type": "string", "description": "Google OAuth access token"}
                        }
                    }}}
                },
                "responses": {
                    "200": {"description": "Authenticated successfully, returns JWT tokens and user"}
                }
            }
        },
        "/api/accounts/login/": {
            "post": {
                "tags": ["Authentication"],
                "summary": "Citizen Login (Obtain JWT)",
                "description": "Authenticates citizen via username/email and returns JWT access & refresh tokens.",
                "requestBody": {
                    "required": True,
                    "content": {"application/json": {"schema": {"$ref": "#/components/schemas/UserLogin"}}}
                },
                "responses": {
                    "200": {"description": "Login successful with tokens"},
                    "400": {"description": "Invalid credentials"}
                }
            }
        },
        "/api/accounts/token/refresh/": {
            "post": {
                "tags": ["Authentication"],
                "summary": "Refresh Access Token",
                "description": "Generates a fresh access token using a valid refresh token.",
                "requestBody": {
                    "required": True,
                    "content": {"application/json": {"schema": {"$ref": "#/components/schemas/TokenRefresh"}}}
                },
                "responses": {
                    "200": {"description": "Token refreshed"},
                    "400": {"description": "Invalid or expired refresh token"}
                }
            }
        },
        "/api/accounts/profile/": {
            "get": {
                "tags": ["User Profile"],
                "summary": "Get Current User Profile",
                "description": "Retrieves the authenticated citizen's personal and emergency profile.",
                "security": [{"BearerAuth": []}],
                "responses": {
                    "200": {"description": "Profile data"},
                    "401": {"description": "Unauthorized - Missing or invalid token"}
                }
            },
            "patch": {
                "tags": ["User Profile"],
                "summary": "Update Profile Details",
                "description": "Update citizen profile information (phone, address, emergency contact).",
                "security": [{"BearerAuth": []}],
                "requestBody": {
                    "required": True,
                    "content": {"application/json": {"schema": {"type": "object"}}}
                },
                "responses": {
                    "200": {"description": "Profile updated"},
                    "401": {"description": "Unauthorized"}
                }
            }
        },
        "/api/emergencies/report/": {
            "post": {
                "tags": ["Emergency Reporting"],
                "summary": "Submit Emergency Report (Citizen)",
                "description": "Authenticated citizen reports an emergency. Request is tied to their user account.",
                "security": [{"BearerAuth": []}],
                "requestBody": {
                    "required": True,
                    "content": {"application/json": {"schema": {"$ref": "#/components/schemas/CitizenEmergencyReport"}}}
                },
                "responses": {
                    "201": {"description": "Emergency reported successfully with tracking_id"},
                    "401": {"description": "Authentication required"}
                }
            }
        },
        "/api/emergencies/guest-report/": {
            "post": {
                "tags": ["Emergency Reporting"],
                "summary": "Submit Emergency Report (Guest / Anonymous)",
                "description": "Allows any person to report an emergency without account registration. Generates an unguessable guest tracking token.",
                "requestBody": {
                    "required": True,
                    "content": {"application/json": {"schema": {"$ref": "#/components/schemas/GuestEmergencyReport"}}}
                },
                "responses": {
                    "201": {"description": "Guest emergency created; returns tracking_id and guest_tracking_token"}
                }
            }
        },
        "/api/emergencies/history/": {
            "get": {
                "tags": ["Emergency Tracking"],
                "summary": "Citizen Request History",
                "description": "Lists all past and active emergency reports submitted by the logged-in citizen.",
                "security": [{"BearerAuth": []}],
                "responses": {
                    "200": {"description": "List of emergency reports for current citizen"},
                    "401": {"description": "Authentication required"}
                }
            }
        },
        "/api/emergencies/detail/{id}/": {
            "get": {
                "tags": ["Emergency Tracking"],
                "summary": "Citizen Emergency Detail & Timeline",
                "description": "Gets full details and status updates history for a specific citizen emergency.",
                "security": [{"BearerAuth": []}],
                "parameters": [
                    {"name": "id", "in": "path", "required": True, "schema": {"type": "string", "format": "uuid"}}
                ],
                "responses": {
                    "200": {"description": "Emergency details with status update history"},
                    "404": {"description": "Not found or not authorized"}
                }
            }
        },
        "/api/emergencies/track/": {
            "get": {
                "tags": ["Emergency Tracking"],
                "summary": "Secure Guest Emergency Tracking (GET)",
                "description": "Allows guests to securely track status using query parameters: `?tracking_id=...&token=...`",
                "parameters": [
                    {"name": "tracking_id", "in": "query", "required": True, "schema": {"type": "string"}},
                    {"name": "token", "in": "query", "required": True, "schema": {"type": "string"}}
                ],
                "responses": {
                    "200": {"description": "Live status and response timeline"},
                    "404": {"description": "Invalid tracking ID or unauthorized token"}
                }
            },
            "post": {
                "tags": ["Emergency Tracking"],
                "summary": "Secure Guest Emergency Tracking (POST)",
                "description": "Allows guests to track status via JSON body with tracking_id and token.",
                "requestBody": {
                    "required": True,
                    "content": {"application/json": {"schema": {"$ref": "#/components/schemas/GuestTrackQuery"}}}
                },
                "responses": {
                    "200": {"description": "Live status and response timeline"},
                    "404": {"description": "Invalid tracking ID or unauthorized token"}
                }
            }
        },
        "/api/emergencies/meta/": {
            "get": {
                "tags": ["Metadata"],
                "summary": "Get Emergency Categories & Severity Levels",
                "description": "Active emergency categories (managed by the Admin in the database) plus severity levels and statuses for the report form.",
                "responses": {
                    "200": {"description": "Choices list"}
                }
            }
        },
        "/api/emergencies/ai-assist/": {
            "post": {
                "tags": ["Emergencies"],
                "summary": "AI suggestion for the report form (advisory only)",
                "description": "Suggests a category, severity and needed services from the situation text. Saves nothing. Rate limited to 20 requests/minute per IP. Uses a built-in rules engine, and an optional free LLM when GROQ_API_KEY is configured.",
                "requestBody": {
                    "required": True,
                    "content": {"application/json": {"schema": {
                        "type": "object",
                        "required": ["description"],
                        "properties": {
                            "description": {"type": "string", "minLength": 10, "example": "Flood water entering the house, children trapped upstairs"},
                            "people": {"type": "integer", "example": 4}
                        }
                    }}}
                },
                "responses": {
                    "200": {"description": "category, severity, needs_ambulance, needs_fire_service, needs_police, suggested_resources, summary, safety_tips, source (rules|llm)"},
                    "400": {"description": "Description too short"},
                    "429": {"description": "Too many requests"}
                }
            }
        },
        "/api/emergencies/media/": {
            "post": {
                "tags": ["Emergencies"],
                "summary": "Attach photos to a report (max 3, JPG/PNG/WEBP, 5 MB each)",
                "description": "multipart/form-data. The owning citizen (Bearer token) or a guest holding the report's tracking token may upload. Anyone else receives 404. Files are stored privately.",
                "requestBody": {
                    "required": True,
                    "content": {"multipart/form-data": {"schema": {
                        "type": "object",
                        "required": ["tracking_id", "images"],
                        "properties": {
                            "tracking_id": {"type": "string", "example": "EMG-20261202-A1B2C3"},
                            "token": {"type": "string", "description": "Guest tracking token (guests only)"},
                            "images": {"type": "array", "items": {"type": "string", "format": "binary"}}
                        }
                    }}}
                },
                "responses": {
                    "201": {"description": "Photos attached"},
                    "400": {"description": "Invalid or too many files"},
                    "404": {"description": "Report not found or not yours"}
                }
            }
        }
    }
}


class SwaggerUIView(View):
    def get(self, request):
        return HttpResponse(SWAGGER_UI_HTML)


class RedocView(View):
    def get(self, request):
        return HttpResponse(REDOC_HTML)


class OpenAPISchemaView(View):
    def get(self, request):
        return JsonResponse(OPENAPI_SPEC)