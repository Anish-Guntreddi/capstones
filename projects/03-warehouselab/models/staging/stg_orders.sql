with source as (
    select * from {{ ref('raw_orders') }}
),

cleaned as (
    select
        order_id::integer       as order_id,
        customer_id::integer    as customer_id,
        order_date::date        as order_date,
        lower(trim(status))     as status
    from source
    where order_id is not null
      and customer_id is not null
      and order_date is not null
)

select * from cleaned
