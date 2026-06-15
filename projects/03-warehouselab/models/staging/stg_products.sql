with source as (
    select * from {{ ref('raw_products') }}
),

deduped as (
    select
        product_id,
        name,
        category,
        unit_price,
        row_number() over (partition by product_id order by product_id) as rn
    from source
),

cleaned as (
    select
        product_id::integer                 as product_id,
        trim(name)                          as product_name,
        trim(category)                      as category,
        unit_price::numeric(10,2)           as unit_price
    from deduped
    where rn = 1
      and product_id is not null
      and unit_price > 0
)

select * from cleaned
