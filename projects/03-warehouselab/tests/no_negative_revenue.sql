-- Singular test: No line item should have negative revenue.
-- Returns rows that FAIL (dbt singular tests fail if any rows are returned).
select
    item_id,
    order_id,
    line_revenue
from {{ ref('fct_order_items') }}
where line_revenue < 0
