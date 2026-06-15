with source as (
    select * from {{ ref('raw_order_items') }}
),

cleaned as (
    select
        item_id::integer        as item_id,
        order_id::integer       as order_id,
        product_id::integer     as product_id,
        quantity::integer       as quantity,
        unit_price::numeric(10,2) as unit_price,
        (quantity::integer * unit_price::numeric(10,2)) as line_revenue
    from source
    where item_id is not null
      and order_id is not null
      and product_id is not null
      and quantity > 0
      and unit_price > 0
)

select * from cleaned
