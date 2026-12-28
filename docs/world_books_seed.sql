-- BookNest — Curated World Books Starter Seed (PostgreSQL / Supabase)
-- Safe to re-run: checks ISBN before inserting.

insert into public.donors (donor_type, name, address, contact, email)
select
  'Community Member',
  'BookNest Global Starter Collection',
  'Community Public Library Hub',
  '+10000000000',
  'catalog@booknest.app'
where not exists (
  select 1 from public.donors where email = 'catalog@booknest.app'
);

with starter_donor as (
  select id from public.donors where email = 'catalog@booknest.app' limit 1
),
seed_books (isbn, title, author, category, book_condition, total_copies, available_copies) as (
  values
    ('9780061120084', 'To Kill a Mockingbird', 'Harper Lee', 'Fiction', 'Good', 4, 4),
    ('9780451524935', '1984', 'George Orwell', 'Fiction', 'Good', 5, 5),
    ('9780060883287', 'One Hundred Years of Solitude', 'Gabriel Garcia Marquez', 'Fiction', 'Good', 3, 3),
    ('9780385474542', 'Things Fall Apart', 'Chinua Achebe', 'Fiction', 'Good', 4, 4),
    ('9780141439518', 'Pride and Prejudice', 'Jane Austen', 'Fiction', 'Good', 4, 4),
    ('9780062315007', 'The Alchemist', 'Paulo Coelho', 'Fiction', 'New', 5, 5),
    ('9780553380163', 'A Brief History of Time', 'Stephen Hawking', 'Science & Tech', 'Good', 4, 4),
    ('9780345539434', 'Cosmos', 'Carl Sagan', 'Science & Tech', 'Good', 3, 3),
    ('9780132350884', 'Clean Code', 'Robert C. Martin', 'Science & Tech', 'New', 4, 4),
    ('9780201616224', 'The Pragmatic Programmer', 'David Thomas & Andrew Hunt', 'Science & Tech', 'Good', 3, 3),
    ('9780262046305', 'Introduction to Algorithms', 'Thomas H. Cormen et al.', 'Textbooks', 'Good', 4, 4),
    ('9780134093413', 'Campbell Biology', 'Lisa A. Urry et al.', 'Textbooks', 'Good', 3, 3),
    ('9780198520115', 'The Feynman Lectures on Physics', 'Richard P. Feynman', 'Textbooks', 'Good', 3, 3),
    ('9780980232776', 'Introduction to Linear Algebra', 'Gilbert Strang', 'Textbooks', 'Good', 4, 4),
    ('9780199571123', 'Oxford English Dictionary (Concise)', 'Oxford University Press', 'Reference', 'Good', 2, 2),
    ('9780300161526', 'The Elements of Style', 'William Strunk Jr. & E. B. White', 'Reference', 'Good', 5, 5),
    ('9780156012195', 'The Little Prince', 'Antoine de Saint-Exupery', 'Children''s', 'New', 6, 6),
    ('9780064400558', 'Charlotte''s Web', 'E. B. White', 'Children''s', 'Good', 5, 5),
    ('9780142410370', 'Matilda', 'Roald Dahl', 'Children''s', 'Good', 5, 5),
    ('9789352605682', 'Quantitative Aptitude for Competitive Examinations', 'R. S. Aggarwal', 'Competitive Exams', 'Good', 6, 6),
    ('9789352837953', 'Indian Polity', 'M. Laxmikanth', 'Competitive Exams', 'New', 5, 5),
    ('9780062316110', 'Sapiens: A Brief History of Humankind', 'Yuval Noah Harari', 'Humanities', 'New', 5, 5),
    ('9780140449334', 'Meditations', 'Marcus Aurelius', 'Humanities', 'Good', 4, 4),
    ('9788173711466', 'Wings of Fire: An Autobiography', 'A. P. J. Abdul Kalam', 'Biographies', 'New', 6, 6),
    ('9780316548182', 'Long Walk to Freedom', 'Nelson Mandela', 'Biographies', 'Good', 4, 4)
)
insert into public.books (
  isbn,
  title,
  author,
  category,
  book_condition,
  total_copies,
  available_copies,
  donor_id,
  date_added
)
select
  s.isbn,
  s.title,
  s.author,
  s.category,
  s.book_condition,
  s.total_copies,
  s.available_copies,
  d.id,
  current_date
from seed_books s
cross join starter_donor d
where not exists (
  select 1 from public.books b where b.isbn = s.isbn
);
