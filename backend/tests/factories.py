import factory

from apps.accounts.models import User, UserRole
from apps.catalog.models import Author, Book, BookCopy, Category, CopyCondition, CopyStatus


class UserFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = User
        skip_postgeneration_save = True

    email = factory.Sequence(lambda n: f"user{n}@library.test")
    first_name = factory.Faker("first_name")
    last_name = factory.Faker("last_name")
    role = UserRole.MEMBER
    is_active = True

    @factory.post_generation
    def password(self, create, extracted, **kwargs):
        raw_password = extracted or "StrongPass123!"
        self.set_password(raw_password)
        if create:
            self.save(update_fields=["password"])


class MemberFactory(UserFactory):
    role = UserRole.MEMBER


class LibrarianFactory(UserFactory):
    role = UserRole.LIBRARIAN
    membership_number = None


class AdminFactory(UserFactory):
    role = UserRole.ADMIN
    membership_number = None
    is_staff = True
    is_superuser = True


class CategoryFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Category

    name = factory.Sequence(lambda n: f"Category {n}")
    slug = factory.Sequence(lambda n: f"category-{n}")


class AuthorFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Author

    name = factory.Faker("name")


class BookFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Book
        skip_postgeneration_save = True

    title = factory.Sequence(lambda n: f"Sample Book {n}")
    category = factory.SubFactory(CategoryFactory)
    publisher = "Athenaeum Press"
    publication_year = 2020
    description = "A cataloged volume."

    @factory.post_generation
    def authors(self, create, extracted, **kwargs):
        if not create:
            return
        if extracted:
            self.authors.set(extracted)
        else:
            self.authors.add(AuthorFactory())


class BookCopyFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = BookCopy

    book = factory.SubFactory(BookFactory)
    barcode = factory.Sequence(lambda n: f"BC-{n:05d}")
    condition = CopyCondition.GOOD
    status = CopyStatus.AVAILABLE
