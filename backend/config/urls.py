from django.contrib import admin
from django.urls import path, include
from config.swagger import SwaggerUIView, RedocView, OpenAPISchemaView

urlpatterns = [
    path('admin/', admin.site.urls),

    # Interactive API Documentation
    path('swagger/', SwaggerUIView.as_view(), name='swagger-ui'),
    path('redoc/', RedocView.as_view(), name='redoc'),
    path('api/schema/', OpenAPISchemaView.as_view(), name='openapi-schema'),

    # API endpoints
    path('api/accounts/', include('accounts.urls', namespace='accounts')),
    path('api/emergencies/', include('emergencies.urls', namespace='emergencies')),
]
