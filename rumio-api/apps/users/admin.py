from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import User


@admin.register(User)
class RumioUserAdmin(UserAdmin):
    fieldsets = UserAdmin.fieldsets + (
        ("Rumio profile", {"fields": ("name", "avatar", "bio")}),
    )
    list_display = ("username", "email", "name", "is_staff", "created_at")
