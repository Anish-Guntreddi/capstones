with order_dates as (
    select
        min(order_date) as min_date,
        max(order_date) as max_date
    from {{ ref('stg_orders') }}
),

date_spine as (
    select
        generate_series(
            (select min_date from order_dates),
            (select max_date from order_dates),
            interval '1 day'
        )::date as date_day
)

select
    date_day                                            as date_day,
    extract(year from date_day)::integer                as year,
    extract(month from date_day)::integer               as month,
    extract(day from date_day)::integer                 as day,
    extract(dow from date_day)::integer                 as day_of_week,
    to_char(date_day, 'Month')                          as month_name,
    to_char(date_day, 'Day')                            as day_name,
    case when extract(dow from date_day) in (0,6) then true else false end as is_weekend
from date_spine
