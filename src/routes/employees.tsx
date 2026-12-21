import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { GraduationCap, Package, Pencil, Plus, Search, Users } from 'lucide-react'
import { toast } from 'sonner'
import { DbErrorBanner } from '@/components/DbErrorBanner'
import { DivisionBadge } from '@/components/DivisionBadge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type {
  Division,
  Employee,
  EmploymentType,
  InventoryItem,
  PayType,
} from '@/db/schema'
import {
  DIVISIONS,
  DIVISION_META,
  EMPLOYMENT_TYPES,
  EMPLOYMENT_TYPE_META,
  PAY_TYPES,
  PAY_TYPE_META,
  formatRupiah,
  getDefaultPayTypeForEmployment,
} from '@/lib/domain'
import { cn } from '@/lib/utils'
import {
  createEmployee,
  getEmployees,
  toggleEmployeeActive,
  updateEmployee,
} from '@/server/employees'
import {
  createInventoryItem,
  getInventoryItems,
  updateInventoryItem,
} from '@/server/stock'

export const Route = createFileRoute('/employees')({
  component: MasterDataPage,
})

function MasterDataPage() {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [divisionFilter, setDivisionFilter] = useState<string>('ALL')

  const [empDialogOpen, setEmpDialogOpen] = useState(false)
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null)
  const [empName, setEmpName] = useState('')
  const [empDivision, setEmpDivision] = useState<Division>('BAR')
  const [empEmploymentType, setEmpEmploymentType] =
    useState<EmploymentType>('FULL_TIME')
  const [empPayType, setEmpPayType] = useState<PayType>('MONTHLY')
  const [empShiftRate, setEmpShiftRate] = useState('0')
  const [empSortOrder, setEmpSortOrder] = useState('0')
  const [empActive, setEmpActive] = useState(true)

  const [itemDialogOpen, setItemDialogOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null)
  const [itemName, setItemName] = useState('')
  const [itemUnit, setItemUnit] = useState('pcs')
  const [itemActive, setItemActive] = useState(true)

  const employeesQuery = useQuery({
    queryKey: ['employees'],
    queryFn: () => getEmployees(),
  })

  const itemsQuery = useQuery({
    queryKey: ['inventory-items'],
    queryFn: () => getInventoryItems(),
  })

  const createEmpMutation = useMutation({
    mutationFn: () =>
      createEmployee({
        data: {
          name: empName,
          primaryDivision: empDivision,
          employmentType: empEmploymentType,
          payType: empPayType,
          shiftRate: Math.max(0, Number.parseInt(empShiftRate || '0', 10) || 0),
          sortOrder: empSortOrder.trim()
            ? Number.parseInt(empSortOrder, 10)
            : undefined,
        },
      }),
    onSuccess: (created) => {
      toast.success(`Kru "${created.name}" berhasil ditambahkan.`)
      setEmpDialogOpen(false)
      queryClient.invalidateQueries({ queryKey: ['employees'] })
      queryClient.invalidateQueries({ queryKey: ['roster'] })
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Gagal menambah kru.')
    },
  })

  const updateEmpMutation = useMutation({
    mutationFn: () => {
      if (!editingEmp) throw new Error('No employee selected')
      return updateEmployee({
        data: {
          id: editingEmp.id,
          name: empName,
          primaryDivision: empDivision,
          employmentType: empEmploymentType,
          payType: empPayType,
          shiftRate: Math.max(0, Number.parseInt(empShiftRate || '0', 10) || 0),
          isActive: empActive,
          sortOrder: Number.parseInt(empSortOrder || '0', 10) || 0,
        },
      })
    },
    onSuccess: (updated) => {
      toast.success(`Data "${updated.name}" diperbarui.`)
      setEmpDialogOpen(false)
      queryClient.invalidateQueries({ queryKey: ['employees'] })
      queryClient.invalidateQueries({ queryKey: ['roster'] })
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Gagal memperbarui kru.')
    },
  })

  const toggleEmpMutation = useMutation({
    mutationFn: (payload: { id: string; isActive: boolean }) =>
      toggleEmployeeActive({ data: payload }),
    onMutate: async (vars) => {
      await queryClient.cancelQueries({ queryKey: ['employees'] })
      const prev = queryClient.getQueryData<Employee[]>(['employees'])
      if (prev) {
        queryClient.setQueryData<Employee[]>(
          ['employees'],
          prev.map((e) =>
            e.id === vars.id ? { ...e, isActive: vars.isActive } : e,
          ),
        )
      }
      return { prev }
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(['employees'], ctx.prev)
      toast.error(
        err instanceof Error ? err.message : 'Gagal mengubah status kru.',
      )
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['employees'] })
      queryClient.invalidateQueries({ queryKey: ['roster'] })
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    },
  })

  const createItemMutation = useMutation({
    mutationFn: () =>
      createInventoryItem({
        data: { name: itemName, unit: itemUnit || 'pcs' },
      }),
    onSuccess: (created) => {
      toast.success(`Item "${created.name}" berhasil ditambahkan.`)
      setItemDialogOpen(false)
      queryClient.invalidateQueries({ queryKey: ['inventory-items'] })
      queryClient.invalidateQueries({ queryKey: ['stock'] })
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Gagal menambah item.')
    },
  })

  const updateItemMutation = useMutation({
    mutationFn: (payload: {
      id: string
      name: string
      unit: string
      isActive: boolean
    }) => updateInventoryItem({ data: payload }),
    onSuccess: (updated) => {
      toast.success(`Item "${updated.name}" diperbarui.`)
      setItemDialogOpen(false)
      queryClient.invalidateQueries({ queryKey: ['inventory-items'] })
      queryClient.invalidateQueries({ queryKey: ['stock'] })
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : 'Gagal memperbarui item.',
      )
    },
  })

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (employeesQuery.data ?? []).filter((e) => {
      if (divisionFilter !== 'ALL' && e.primaryDivision !== divisionFilter) {
        return false
      }
      if (q && !e.name.toLowerCase().includes(q)) return false
      return true
    })
  }, [employeesQuery.data, search, divisionFilter])

  const openAddEmployee = () => {
    const maxOrder = Math.max(
      0,
      ...(employeesQuery.data ?? []).map((e) => e.sortOrder),
    )
    setEditingEmp(null)
    setEmpName('')
    setEmpDivision('BAR')
    setEmpEmploymentType('FULL_TIME')
    setEmpPayType('MONTHLY')
    setEmpShiftRate('0')
    setEmpSortOrder(String(maxOrder + 1))
    setEmpActive(true)
    setEmpDialogOpen(true)
  }

  const openEditEmployee = (emp: Employee) => {
    setEditingEmp(emp)
    setEmpName(emp.name)
    setEmpDivision(emp.primaryDivision)
    setEmpEmploymentType(emp.employmentType)
    setEmpPayType(emp.payType)
    setEmpShiftRate(String(emp.shiftRate ?? 0))
    setEmpSortOrder(String(emp.sortOrder))
    setEmpActive(emp.isActive)
    setEmpDialogOpen(true)
  }

  const openAddItem = () => {
    setEditingItem(null)
    setItemName('')
    setItemUnit('pcs')
    setItemActive(true)
    setItemDialogOpen(true)
  }

  const openEditItem = (item: InventoryItem) => {
    setEditingItem(item)
    setItemName(item.name)
    setItemUnit(item.unit)
    setItemActive(item.isActive)
    setItemDialogOpen(true)
  }

  if (employeesQuery.isError || itemsQuery.isError) {
    return (
      <div className="space-y-4">
        <h1 className="text-lg font-bold tracking-tight">Master Data</h1>
        <DbErrorBanner
          error={employeesQuery.error ?? itemsQuery.error}
          onRetry={() => {
            employeesQuery.refetch()
            itemsQuery.refetch()
          }}
        />
      </div>
    )
  }

  const totalEmp = employeesQuery.data?.length ?? 0
  const activeEmp =
    employeesQuery.data?.filter((e) => e.isActive).length ?? 0
  const totalItems = itemsQuery.data?.length ?? 0

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-bold tracking-tight text-foreground">
          Master Data Outlet
        </h1>
        <p className="text-xs text-muted-foreground mt-0.5">
          Kelola daftar kru aktif/non-aktif, pembagian divisi, dan daftar item
          stok harian.
        </p>
      </div>

      <Tabs defaultValue="employees">
        <TabsList className="grid w-full grid-cols-2 sm:inline-flex sm:w-auto">
          <TabsTrigger value="employees" className="gap-1.5">
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            Kru Outlet ({activeEmp}/{totalEmp})
          </TabsTrigger>
          <TabsTrigger value="inventory" className="gap-1.5">
            <Package className="h-3.5 w-3.5" aria-hidden="true" />
            Item Inventori ({totalItems})
          </TabsTrigger>
        </TabsList>

        {/* Employees Tab */}
        <TabsContent value="employees" className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:flex-none sm:w-56">
                <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <Input
                  aria-label="Cari nama kru"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama kru..."
                  className="pl-8"
                />
              </div>
              <Select
                value={divisionFilter}
                onValueChange={setDivisionFilter}
              >
                <SelectTrigger
                  aria-label="Filter divisi"
                  className="w-36"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Semua Divisi</SelectItem>
                  {DIVISIONS.map((div) => (
                    <SelectItem key={div} value={div}>
                      {DIVISION_META[div].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Button onClick={openAddEmployee}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Tambah Kru
            </Button>
          </div>

          <Card className="overflow-hidden">
            <CardContent className="p-0">
              {employeesQuery.isLoading ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  Memuat data kru...
                </div>
              ) : filteredEmployees.length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground space-y-2.5">
                  <p>Tidak ada kru yang sesuai filter.</p>
                  {(search.trim() !== '' || divisionFilter !== 'ALL') && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setSearch('')
                        setDivisionFilter('ALL')
                      }}
                    >
                      Reset Filter
                    </Button>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-border bg-muted/50 text-[11px] text-muted-foreground">
                        <th className="px-3 py-2 text-left font-semibold w-14">
                          Urutan
                        </th>
                        <th className="px-3 py-2 text-left font-semibold">
                          Nama Kru
                        </th>
                        <th className="px-3 py-2 text-left font-semibold">
                          Divisi Utama
                        </th>
                        <th className="px-3 py-2 text-left font-semibold">
                          Pola Kerja
                        </th>
                        <th className="px-3 py-2 text-right font-semibold">
                          Skema &amp; Gaji
                        </th>
                        <th className="px-3 py-2 text-left font-semibold">
                          Status
                        </th>
                        <th className="px-3 py-2 text-right font-semibold w-24">
                          Aksi
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredEmployees.map((emp) => (
                        <tr
                          key={emp.id}
                          className={cn(
                            'border-b border-border/70 transition-colors hover:bg-muted/30',
                            !emp.isActive && 'opacity-60 bg-muted/20',
                          )}
                        >
                          <td className="px-3 py-2 font-mono text-muted-foreground tabular-nums">
                            #{emp.sortOrder}
                          </td>
                          <td className="px-3 py-2 font-medium text-foreground">
                            {emp.name}
                          </td>
                          <td className="px-3 py-2">
                            <DivisionBadge division={emp.primaryDivision} />
                          </td>
                          <td className="px-3 py-2">
                            <Badge
                              variant="outline"
                              className={cn(
                                'gap-1 font-medium text-[11px]',
                                EMPLOYMENT_TYPE_META[emp.employmentType]
                                  .badgeClass,
                              )}
                              title={
                                EMPLOYMENT_TYPE_META[emp.employmentType]
                                  .description
                              }
                            >
                              {(emp.employmentType === 'PART_TIME_WEEKEND' ||
                                emp.employmentType === 'STUDENT_EVENING') && (
                                <GraduationCap className="h-3 w-3" />
                              )}
                              {
                                EMPLOYMENT_TYPE_META[emp.employmentType]
                                  .shortLabel
                              }
                            </Badge>
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {emp.shiftRate > 0 ? (
                              <div className="inline-flex items-baseline gap-1">
                                <span className="font-medium text-foreground">
                                  {formatRupiah(emp.shiftRate)}
                                </span>
                                <span className="text-[10px] text-muted-foreground">
                                  {PAY_TYPE_META[emp.payType].unitSuffix}
                                </span>
                              </div>
                            ) : (
                              <span className="text-[11px] text-muted-foreground">
                                {PAY_TYPE_META[emp.payType].shortLabel} · Belum
                                diatur
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-2">
                              <Switch
                                checked={emp.isActive}
                                onCheckedChange={(checked) =>
                                  toggleEmpMutation.mutate({
                                    id: emp.id,
                                    isActive: checked,
                                  })
                                }
                                aria-label={`Aktifkan ${emp.name}`}
                              />
                              <span className="text-[11px] text-muted-foreground">
                                {emp.isActive ? 'Aktif' : 'Non-aktif'}
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-1.5 text-right">
                            <Button
                              size="sm"
                              variant="ghost"
                              className="md:h-7 px-2"
                              onClick={() => openEditEmployee(emp)}
                            >
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                              Edit
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Inventory Items Tab */}
        <TabsContent value="inventory" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              Item aktif tampil di pilihan Dashboard dan Buku Stok Harian.
            </p>
            <Button onClick={openAddItem}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Tambah Item
            </Button>
          </div>

          <Card className="overflow-hidden">
            <CardContent className="p-0">
              {itemsQuery.isLoading ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  Memuat item inventori...
                </div>
              ) : (itemsQuery.data ?? []).length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  Belum ada item inventori.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-border bg-muted/50 text-[11px] text-muted-foreground">
                        <th className="px-3 py-2 text-left font-semibold">
                          Nama Item
                        </th>
                        <th className="px-3 py-2 text-left font-semibold">
                          Satuan
                        </th>
                        <th className="px-3 py-2 text-left font-semibold">
                          Status
                        </th>
                        <th className="px-3 py-2 text-right font-semibold w-24">
                          Aksi
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {(itemsQuery.data ?? []).map((item) => (
                        <tr
                          key={item.id}
                          className={cn(
                            'border-b border-border/70 transition-colors hover:bg-muted/30',
                            !item.isActive && 'opacity-60 bg-muted/20',
                          )}
                        >
                          <td className="px-3 py-2 font-medium text-foreground">
                            {item.name}
                          </td>
                          <td className="px-3 py-2">
                            <Badge variant="secondary">{item.unit}</Badge>
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-2">
                              <Switch
                                checked={item.isActive}
                                onCheckedChange={(checked) =>
                                  updateItemMutation.mutate({
                                    id: item.id,
                                    name: item.name,
                                    unit: item.unit,
                                    isActive: checked,
                                  })
                                }
                                aria-label={`Aktifkan ${item.name}`}
                              />
                              <span className="text-[11px] text-muted-foreground">
                                {item.isActive ? 'Aktif' : 'Non-aktif'}
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-1.5 text-right">
                            <Button
                              size="sm"
                              variant="ghost"
                              className="md:h-7 px-2"
                              onClick={() => openEditItem(item)}
                            >
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                              Edit
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Add / Edit Employee Dialog */}
      <Dialog open={empDialogOpen} onOpenChange={setEmpDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingEmp ? 'Edit Data Kru' : 'Tambah Kru Baru'}
            </DialogTitle>
            <DialogDescription>
              Kru aktif otomatis muncul pada matriks Shift Roster.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (!empName.trim()) return
              if (editingEmp) {
                updateEmpMutation.mutate()
              } else {
                createEmpMutation.mutate()
              }
            }}
            className="space-y-3"
          >
            <div className="space-y-1">
              <Label htmlFor="emp-name">Nama Kru</Label>
              <Input
                id="emp-name"
                value={empName}
                onChange={(e) => setEmpName(e.target.value)}
                placeholder="Nama lengkap / panggilan"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="emp-division">Divisi Utama</Label>
                <Select
                  value={empDivision}
                  onValueChange={(val) => setEmpDivision(val as Division)}
                >
                  <SelectTrigger id="emp-division">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DIVISIONS.map((div) => (
                      <SelectItem key={div} value={div}>
                        {DIVISION_META[div].label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="emp-order">Urutan Tampil</Label>
                <Input
                  id="emp-order"
                  type="number"
                  min={0}
                  value={empSortOrder}
                  onChange={(e) => setEmpSortOrder(e.target.value)}
                  className="tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="emp-employment-type">Pola Kerja / Jadwal</Label>
              <Select
                value={empEmploymentType}
                onValueChange={(val) => {
                  const nextType = val as EmploymentType
                  setEmpEmploymentType(nextType)
                  if (!editingEmp) {
                    setEmpPayType(getDefaultPayTypeForEmployment(nextType))
                  }
                }}
              >
                <SelectTrigger id="emp-employment-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EMPLOYMENT_TYPES.map((type) => (
                    <SelectItem key={type} value={type}>
                      {EMPLOYMENT_TYPE_META[type].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                {EMPLOYMENT_TYPE_META[empEmploymentType].description}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="emp-pay-type">Skema Penggajian</Label>
                <Select
                  value={empPayType}
                  onValueChange={(val) => setEmpPayType(val as PayType)}
                >
                  <SelectTrigger id="emp-pay-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PAY_TYPES.map((pt) => (
                      <SelectItem key={pt} value={pt}>
                        {PAY_TYPE_META[pt].label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="emp-shift-rate">
                  {empPayType === 'MONTHLY'
                    ? 'Gaji Pokok Bulanan (Rp)'
                    : 'Tarif per Shift (Rp)'}
                </Label>
                <Input
                  id="emp-shift-rate"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={empShiftRate}
                  onChange={(e) => setEmpShiftRate(e.target.value)}
                  placeholder={
                    empPayType === 'MONTHLY'
                      ? 'Contoh: 1400000'
                      : 'Contoh: 36666'
                  }
                  className="tabular-nums"
                />
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground -mt-1.5">
              {PAY_TYPE_META[empPayType].description}
            </p>

            {editingEmp && (
              <div className="flex items-center justify-between rounded-md border border-border bg-muted/40 px-3 py-2">
                <Label htmlFor="emp-active" className="cursor-pointer">
                  Status Aktif
                </Label>
                <Switch
                  id="emp-active"
                  checked={empActive}
                  onCheckedChange={setEmpActive}
                />
              </div>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEmpDialogOpen(false)}
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={
                  createEmpMutation.isPending || updateEmpMutation.isPending
                }
              >
                {createEmpMutation.isPending || updateEmpMutation.isPending
                  ? 'Menyimpan...'
                  : 'Simpan'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Add / Edit Inventory Item Dialog */}
      <Dialog open={itemDialogOpen} onOpenChange={setItemDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingItem ? 'Edit Item Inventori' : 'Tambah Item Inventori'}
            </DialogTitle>
            <DialogDescription>
              Atur nama dan satuan untuk pencatatan stok harian.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (!itemName.trim()) return
              if (editingItem) {
                updateItemMutation.mutate({
                  id: editingItem.id,
                  name: itemName,
                  unit: itemUnit || 'pcs',
                  isActive: itemActive,
                })
              } else {
                createItemMutation.mutate()
              }
            }}
            className="space-y-3"
          >
            <div className="space-y-1">
              <Label htmlFor="item-name">Nama Item</Label>
              <Input
                id="item-name"
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="Contoh: Ayam, Sosis, Es Batu..."
                required
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="item-unit">Satuan</Label>
              <Input
                id="item-unit"
                value={itemUnit}
                onChange={(e) => setItemUnit(e.target.value)}
                placeholder="pcs / pack / kg"
                required
              />
            </div>

            {editingItem && (
              <div className="flex items-center justify-between rounded-md border border-border bg-muted/40 px-3 py-2">
                <Label htmlFor="item-active" className="cursor-pointer">
                  Status Aktif
                </Label>
                <Switch
                  id="item-active"
                  checked={itemActive}
                  onCheckedChange={setItemActive}
                />
              </div>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setItemDialogOpen(false)}
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={
                  createItemMutation.isPending || updateItemMutation.isPending
                }
              >
                {createItemMutation.isPending || updateItemMutation.isPending
                  ? 'Menyimpan...'
                  : 'Simpan'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
