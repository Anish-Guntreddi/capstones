-- Singular test: Total revenue in fct_order_items must equal
-- total revenue calculated directly from stg_order_items.
-- Returns rows if the two totals differ by more than $0.01.
with fct_total as (
    select sum(line_revenue) as fct_revenue
    from {{ ref('fct_order_items') }}
),

stg_total as (
    select sum(line_revenue) as stg_revenue
    from {{ ref('stg_order_items') }}
)

select
    fct_total.fct_revenue,
    stg_total.stg_revenue,
    abs(fct_total.fct_revenue - stg_total.stg_revenue) as difference
from fct_total
cross join stg_total
where abs(fct_total.fct_revenue - stg_total.stg_revenue) > 0.01
