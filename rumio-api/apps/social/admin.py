from django.contrib import admin

from .models import Comment, Download, Follow, Like

admin.site.register(Like)
admin.site.register(Comment)
admin.site.register(Follow)
admin.site.register(Download)
