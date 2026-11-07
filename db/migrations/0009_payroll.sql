-- Payroll engine: statutory lines have no configurable pay component.
alter table app.payroll_result_line alter column pay_component_id drop not null;
alter table app.payroll_result_line add column line_kind text not null default 'COMPONENT'
  check (line_kind in ('COMPONENT', 'STATUTORY', 'EMPLOYER'));
alter table app.payroll_result_line add constraint payroll_line_component_kind
  check ((line_kind = 'COMPONENT' and pay_component_id is not null)
    or (line_kind in ('STATUTORY', 'EMPLOYER') and pay_component_id is null));

-- Legacy industrial premiums are unspecified. An enrolled employee requires
-- an explicit industry-specific rate: 15000 ppm means 1.5 percent.
alter table app.insurance_profile add column industrial_rate_ppm integer
  check (industrial_rate_ppm between 0 and 1000000);

create index payroll_result_run_scope on app.payroll_result(company_id, payroll_run_id);
create index payroll_line_result_scope on app.payroll_result_line(company_id, payroll_result_id);
