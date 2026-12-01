import type { Employee } from '@prisma/client'

export type EmployeeWithSupervisor = Employee & { supervisor?: Employee | null }

export function employeeDTO(e: EmployeeWithSupervisor) {
  return {
    id: e.id,
    code: e.code,
    fullName: e.fullName,
    email: e.email,
    position: e.position,
    department: e.department,
    phone: e.phone,
    hireDate: e.hireDate,
    supervisorId: e.supervisorId,
    supervisorName: e.supervisor?.fullName ?? null,
    isHR: e.isHR,
    active: e.active,
    leftAt: e.leftAt,
  }
}

export type EmployeeDTO = ReturnType<typeof employeeDTO>
