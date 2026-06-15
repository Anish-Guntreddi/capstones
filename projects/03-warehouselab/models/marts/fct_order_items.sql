with items as (
    select * from {{ ref('stg_order_items') }}
),

orders as (
    select * from {{ ref('stg_orders') }}
)

select
    i.item_id,
    i.order_id,
    o.customer_id,
    i.product_id,
    o.order_date,
    o.status,
    i.quantity,
    i.unit_price,
    i.line_revenue
from items i
left join orders o on i.order_id = o.order_id
