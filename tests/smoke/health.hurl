# COBIL-ONE API Smoke Test Suite (Read-Only)
# GET requests to verified existing endpoints

# 1. Health check endpoint (Public, Read-Only -> 200 OK)
GET {{base}}/api/health
HTTP 200

# 2. Public Feature Flags endpoint (Public, Read-Only -> 200 OK)
GET {{base}}/api/public/feature-flags
HTTP 200

# 3. Dashboard stats endpoint (Protected -> 401 Unauthorized without token)
GET {{base}}/api/dashboard/stats
HTTP 401

# 4. Companies branches endpoint (Protected -> 401 Unauthorized without token)
GET {{base}}/api/companies/branches
HTTP 401
