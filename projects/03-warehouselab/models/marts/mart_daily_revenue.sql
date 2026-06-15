with fct as (
    select * from {{ ref('fct_order_items') }}
)

select
    order_date,
    count(distinct order_id)    as order_count,
    count(item_id)              as item_count,
    sum(quantity)               as total_quantity,
    sum(line_revenue)           as total_revenue
from fct
group by order_date
order by order_date
