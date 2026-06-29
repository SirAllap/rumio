from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):
    """Rumio user.

    Extends Django's ``AbstractUser`` (which provides ``username``, ``email``
    and ``password``) with profile fields.
    """

    email = models.EmailField(unique=True)
    email_verified = models.BooleanField(default=False)
    name = models.CharField(max_length=150, blank=True)
    avatar = models.ImageField(upload_to="avatars/", blank=True, null=True)
    bio = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.username
