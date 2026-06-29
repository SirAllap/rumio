"""Authentication backend allowing login with either username or email."""
from django.contrib.auth import get_user_model
from django.contrib.auth.backends import ModelBackend

User = get_user_model()


class EmailOrUsernameModelBackend(ModelBackend):
    """Authenticate against username (exact) or email (case-insensitive).

    SimpleJWT's login passes whatever the user typed as ``username``; we resolve
    it to an account by either field so people can sign in with their email too.
    """

    def authenticate(self, request, username=None, password=None, **kwargs):
        if not username or not password:
            return None
        user = (
            User.objects.filter(username=username).first()
            or User.objects.filter(email__iexact=username).first()
        )
        if user is None:
            # Run the hasher once on a miss so response time doesn't reveal
            # whether the identifier exists (timing-based enumeration).
            User().set_password(password)
            return None
        if user.check_password(password) and self.user_can_authenticate(user):
            return user
        return None
