from django.contrib import admin

from .models import Challenge, ChallengeUser


@admin.register(Challenge)
class ChallengeAdmin(admin.ModelAdmin):
    list_display = ("title", "activity_type", "target_count", "start_date", "end_date")


@admin.register(ChallengeUser)
class ChallengeUserAdmin(admin.ModelAdmin):
    list_display = ("challenge", "user", "progress", "completed_at")
