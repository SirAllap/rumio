from django.contrib import admin

from .models import Comment, Download, Follow, Like, Saved

admin.site.register(Like)
admin.site.register(Comment)
admin.site.register(Follow)
admin.site.register(Download)
admin.site.register(Saved)
