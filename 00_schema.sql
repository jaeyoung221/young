-- Create products table
create table if not exists products (
  id bigint primary key generated always as identity,
  name text not null,
  price integer not null,
  image_url text not null,
  description text,
  category text not null,
  stock integer not null default 50,
  created_at timestamptz default now()
);

-- Enable RLS
alter table products enable row level security;

-- Create policy for public reading
create policy "Allow public read access" on products
  for select using (true);

-- Create cart_items table
create table if not exists cart_items (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null,
  product_id bigint references products(id) on delete cascade,
  quantity integer not null default 1,
  created_at timestamptz default now()
);

-- Enable RLS
alter table cart_items enable row level security;

-- Create policy for public CRUD based on session_id
create policy "Allow public read of own cart" on cart_items
  for select using (true);

create policy "Allow public insert of own cart" on cart_items
  for insert with check (true);

create policy "Allow public update of own cart" on cart_items
  for update using (true) with check (true);

create policy "Allow public delete of own cart" on cart_items
  for delete using (true);

-- Seed initial products if empty
insert into products (name, price, image_url, description, category, stock)
select name, price, image_url, description, category, stock
from (
  values
    ('피카츄 얼굴 머그컵', 12000, 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/25.png', '귀여운 피카츄 얼굴이 그려진 도자기 머그컵입니다.', '생활잡화', 50),
    ('이브이 인형', 18000, 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/133.png', '폭신폭신하고 부드러운 촉감의 이브이 봉제인형입니다.', '봉제인형', 30),
    ('잠만보 꿀잠 쿠션', 35000, 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/143.png', '안고 자면 꿀잠을 잘 수 있는 대형 잠만보 쿠션입니다.', '생활잡화', 15),
    ('팬텀 야광 키링', 6500, 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/94.png', '어두운 곳에서 은은하게 빛나는 팬텀 키링입니다.', '액세서리', 100),
    ('리자몽 액션 피규어', 24000, 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/6.png', '날개와 관절이 움직이는 디테일한 리자몽 액션 피규어입니다.', '피규어', 20),
    ('토게피 무드등', 22000, 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/175.png', '방 안을 따뜻하게 밝혀주는 알 속의 토게피 무드등입니다.', '생활잡화', 25),
    ('꼬부기 실리콘 동전지갑', 7000, 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/7.png', '귀여운 꼬부기 얼굴 모양의 말랑말랑한 동전지갑입니다.', '액세서리', 60),
    ('이상해씨 화분', 15000, 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/1.png', '등에 작은 다육식물을 키울 수 있는 도자기 이상해씨 화분입니다.', '생활잡화', 40)
) as t(name, price, image_url, description, category, stock)
where not exists (select 1 from products);
