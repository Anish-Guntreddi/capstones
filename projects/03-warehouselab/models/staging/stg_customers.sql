with source as (
    select * from {{ ref('raw_customers') }}
),

deduped as (
    select
        customer_id,
        name,
        email,
        signup_date,
        country,
        row_number() over (partition by customer_id order by signup_date) as rn
    from source
),

cleaned as (
    select
        customer_id::integer                        as customer_id,
        trim(name)                                  as customer_name,
        lower(trim(coalesce(email, 'unknown')))     as email,
        signup_date::date                           as signup_date,
        upper(trim(country))                        as country
    from deduped
    where rn = 1
      and customer_id is not null
)

select * from cleaned
