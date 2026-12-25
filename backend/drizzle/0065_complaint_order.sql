-- C-кезең (47-құжат №8): алдын ала тапсырыс / жоспар (app.orders) бойынша шағымда бірлік қайтару
alter table app.complaints add column if not exists order_id uuid references app.orders(id);
create index if not exists complaints_order_idx on app.complaints(order_id) where order_id is not null;
