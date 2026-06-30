from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import DeviceToken, SocialAccount, User


@admin.register(User)
class RumioUserAdmin(UserAdmin):
    fieldsets = UserAdmin.fieldsets + (
        (
            "Rumio profile",
            {
                "fields": (
                    "name",
                    "avatar",
                    "bio",
                    "email_verified",
                    "is_premium",
                    "premium_until",
                )
            },
        ),
    )
    list_display = (
        "username",
        "email",
        "name",
        "is_premium",
        "is_staff",
        "created_at",
    )
    list_filter = UserAdmin.list_filter + ("is_premium",)


@admin.register(SocialAccount)
class SocialAccountAdmin(admin.ModelAdmin):
    list_display = ("provider", "uid", "user", "created_at")
    search_fields = ("uid", "user__username", "user__email")
    list_filter = ("provider",)


@admin.register(DeviceToken)
class DeviceTokenAdmin(admin.ModelAdmin):
    list_display = ("user", "platform", "updated_at")
    search_fields = ("token", "user__username", "user__email")
    list_filter = ("platform",)
