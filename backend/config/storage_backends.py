"""
One shared definition of "where a private upload lives" for the whole project.

Two model fields need this: EmergencyMedia.image (a citizen/guest's emergency photo) and
CustomUser.avatar (a profile picture). Both used to each carry their own, separately written
FileSystemStorage(location=BASE_DIR / 'private_media') — same idea, copy-pasted twice. That
duplication is fixed here: there is now exactly one function, private_storage(), that decides
what "private storage" means, and the two model files just call it (see the small wrapper
functions left in emergencies/models.py and accounts/models.py, kept there only because
existing migrations already reference their exact names — see their docstrings).

Zero-budget-friendly by default: this project runs happily with NO cloud account at all. Until
one of the two credential sets below is present in the environment, private_storage() returns
the same local-disk FileSystemStorage this project always used (backend/private_media/), so a
fresh clone with an empty .env keeps working exactly as before. No other code in the project
needs to change either way, because every upload already goes through this one function instead
of constructing a storage class directly.

Two cloud backends are supported, checked in this order:
  1. Cloudinary — CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET.
     Picked first because it is the one actually in use right now (no AWS billing set up yet).
  2. Amazon S3  — AWS_STORAGE_BUCKET_NAME / AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY.
     Left in place, unused, for whenever the AWS account is ready — switching later only means
     setting those three variables instead of the Cloudinary ones (and the two stay mutually
     exclusive: if both happen to be set, Cloudinary wins, since it is checked first).
If neither set is present, local disk is used, exactly as before.
"""
import urllib.error
import urllib.request

from django.conf import settings
from django.core.files.base import ContentFile
from django.core.files.storage import FileSystemStorage, Storage


def s3_is_configured():
    """True once all three AWS settings are present. Used here, and safe to reuse anywhere
    else that needs to know which backend is active (e.g. a health-check or an admin page)."""
    return bool(
        getattr(settings, 'AWS_STORAGE_BUCKET_NAME', '')
        and getattr(settings, 'AWS_ACCESS_KEY_ID', '')
        and getattr(settings, 'AWS_SECRET_ACCESS_KEY', '')
    )


def cloudinary_is_configured():
    """True once all three Cloudinary settings are present (same idea as s3_is_configured())."""
    return bool(
        getattr(settings, 'CLOUDINARY_CLOUD_NAME', '')
        and getattr(settings, 'CLOUDINARY_API_KEY', '')
        and getattr(settings, 'CLOUDINARY_API_SECRET', '')
    )


class CloudinaryPrivateStorage(Storage):
    """
    A small Django Storage backend around Cloudinary, written by hand (no extra Cloudinary-Django
    package) so it can be dropped in next to S3Storage above with the exact same contract: every
    file is uploaded with type='authenticated', which means Cloudinary will NEVER serve it on a
    plain guessable URL — only on a signed link that this class generates and that expires.

    Every call below configures the Cloudinary SDK from Django's settings first (`_configure()`),
    rather than once at import time, so this class behaves correctly even if CLOUDINARY_* is
    only added to the environment after the server already started (e.g. in a long-running
    worker process whose env was reloaded) — cheap to call repeatedly, no network request.

    `.open()` is the one method that needs a comment: Cloudinary has no local disk to open a
    file from, so reading a file (see accounts/views.py's AvatarView.get(), which still just
    calls `request.user.avatar.open('rb')`) works by following the same signed URL `.url()`
    would give out and downloading the bytes once. That is an extra network hop compared to
    local disk or S3, but avatars/emergency photos here are capped at a few MB, so it stays
    fast enough, and it means the view code did not have to change at all to support Cloudinary.
    """

    def _configure(self):
        import cloudinary
        cloudinary.config(
            cloud_name=settings.CLOUDINARY_CLOUD_NAME,
            api_key=settings.CLOUDINARY_API_KEY,
            api_secret=settings.CLOUDINARY_API_SECRET,
            secure=True,
        )

    def _server_timestamp(self):
        """Read current UTC unix time from Cloudinary's HTTP Date header as a fallback when the
        host/container clock is skewed by more than 1 hour (which Cloudinary rejects as
        'Stale request'). Even error responses (401/404/405) carry the server's Date header.
        Returns an int unix timestamp, or None if unavailable."""
        from email.utils import parsedate_to_datetime
        for url in (
            f'https://api.cloudinary.com/v1_1/{settings.CLOUDINARY_CLOUD_NAME}/ping',
            'https://api.cloudinary.com',
            'https://res.cloudinary.com',
        ):
            for method in ('HEAD', 'GET'):
                try:
                    req = urllib.request.Request(url, method=method)
                    with urllib.request.urlopen(req, timeout=5) as resp:
                        date_hdr = resp.headers.get('Date')
                except urllib.error.HTTPError as exc:
                    date_hdr = exc.headers.get('Date') if exc.headers else None
                except Exception:
                    date_hdr = None
                if date_hdr:
                    try:
                        return int(parsedate_to_datetime(date_hdr).timestamp())
                    except Exception:
                        pass
        return None

    def _save(self, name, content):
        import cloudinary.exceptions
        import cloudinary.uploader
        self._configure()
        options = {
            'public_id': name,
            'resource_type': 'auto',      # let Cloudinary tell image/video/raw apart on its own
            'type': 'authenticated',      # never reachable without a signed URL
            'overwrite': True,
            'unique_filename': False,     # keep the exact name Django's upload_to already built
            'invalidate': True,
        }
        try:
            result = cloudinary.uploader.upload(content, **options)
        except cloudinary.exceptions.BadRequest as exc:
            if 'stale request' not in str(exc).lower():
                raise
            server_ts = self._server_timestamp()
            if server_ts is None:
                raise
            if hasattr(content, 'seek'):
                content.seek(0)
            result = cloudinary.uploader.upload(content, timestamp=server_ts, **options)
        return result['public_id']

    def get_available_name(self, name, max_length=None):
        # The S3 branch above sets file_overwrite=False (never replace a same-named file);
        # here it is the opposite on purpose — _save() always overwrites the exact name it is
        # given (overwrite=True, unique_filename=False), so Django must not invent an alternate
        # name for us (its default get_available_name() would, by calling exists() in a loop).
        return name

    def exists(self, name):
        # Always "not yet there": the only code path that writes here is _save(), which
        # overwrites on purpose, so nothing needs Django's find-a-free-name dance.
        return False

    def url(self, name):
        import cloudinary.utils
        self._configure()
        options = {
            'resource_type': 'image',
            'type': 'authenticated',
            'sign_url': True,
            'secure': True,
        }
        if '.' in name:
            ext = name.rsplit('.', 1)[-1].lower()
            if ext in ('jpg', 'jpeg', 'png', 'webp'):
                options['format'] = ext
        signed_url, _ = cloudinary.utils.cloudinary_url(name, **options)
        return signed_url

    def open(self, name, mode='rb'):
        try:
            with urllib.request.urlopen(self.url(name), timeout=10) as response:
                return ContentFile(response.read(), name=name)
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                raise FileNotFoundError(name) from exc
            raise

    def delete(self, name):
        import cloudinary.uploader
        self._configure()
        cloudinary.uploader.destroy(name, resource_type='image', type='authenticated', invalidate=True)

    def size(self, name):
        # Nothing in this project reads this today (field.size_bytes is stored separately in
        # the DB instead — see EmergencyMedia.size_bytes); raise rather than guess.
        raise NotImplementedError('CloudinaryPrivateStorage does not track size independently.')


def private_storage():
    """
    Storage for a file that must NEVER be reachable by a plain, public, guessable URL —
    only through a view that has already checked who is asking (see accounts/views.py's
    AvatarView, and emergencies/views.py's EmergencyMediaUploadView).

      - On Cloudinary : uploaded as type='authenticated'. `.url` gives a signed link, and
                        `.open()` follows that same signed link to read the bytes back
                        (see CloudinaryPrivateStorage's docstring above for why).
      - On S3         : a private bucket (public access blocked at the bucket level — this
                        code does not rely on per-object ACLs, since AWS's modern default
                        disables those). `.url` returns a signed link that expires in 5
                        minutes, for the rare case some code ever reads it directly instead
                        of streaming through Django.
      - Locally       : backend/private_media/, served only by the Django view that owns the
                        file — exactly how this project worked before any cloud storage existed.

    Whichever branch is picked, everything in this project opens the file the same way —
    `field.open('rb')` — so no view ever needs to know or care which backend is active.
    """
    if cloudinary_is_configured():
        return CloudinaryPrivateStorage()
    if s3_is_configured():
        from storages.backends.s3 import S3Storage
        return S3Storage(
            bucket_name=settings.AWS_STORAGE_BUCKET_NAME,
            region_name=settings.AWS_S3_REGION_NAME,
            location='private',          # everything lands under s3://<bucket>/private/...
            default_acl=None,            # no per-object ACLs — the bucket itself is private
            querystring_auth=True,       # .url gives a signed, time-limited link, never a public one
            querystring_expire=300,      # that link stops working after 5 minutes
            file_overwrite=False,        # never silently replace a same-named file
        )
    return FileSystemStorage(location=settings.BASE_DIR / 'private_media')
