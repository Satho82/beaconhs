'use client'

import { useMemo, useState } from 'react'
import { Droplets, Zap, Thermometer, Armchair, Refrigerator, Ellipsis } from 'lucide-react'
import { FileUpload, type AttachedFile } from '@/components/file-upload'
import { Button, Input, Label, Select, Textarea } from '@beaconhs/ui'
import { useGeneratedValueTranslations } from '@/i18n/generated'
import { reportMaintenanceIssueAction } from '@/app/(app)/hospitality/properties/actions'

const categories = [
  { key: 'Plumbing', icon: Droplets },
  { key: 'Electrical', icon: Zap },
  { key: 'Heating & cooling', icon: Thermometer },
  { key: 'Furniture', icon: Armchair },
  { key: 'Appliances', icon: Refrigerator },
  { key: 'Other', icon: Ellipsis },
] as const

type PropertyOption = { id: string; name: string }
type RoomOption = { id: string; propertyId: string; label: string }

export function QuickMaintenanceForm({
  properties,
  rooms,
}: {
  properties: PropertyOption[]
  rooms: RoomOption[]
}) {
  const t = useGeneratedValueTranslations()
  const [photos, setPhotos] = useState<AttachedFile[]>([])
  const [propertyId, setPropertyId] = useState(properties.length === 1 ? properties[0]!.id : '')
  const availableRooms = useMemo(
    () => rooms.filter((room) => !propertyId || room.propertyId === propertyId),
    [propertyId, rooms],
  )

  return (
    <form action={reportMaintenanceIssueAction} className="mt-6 grid gap-4">
      <input type="hidden" name="source" value="front_office" />
      <section className="uv-surface grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
        <div className="sm:col-span-2">
          <h2 className="text-lg font-semibold">{t('Location')}</h2>
          <p className="text-sm text-slate-500">
            {t('Select the property and room where the issue is located.')}
          </p>
        </div>
        {properties.length === 1 ? (
          <div className="rounded-lg bg-[rgb(var(--color-primary)/0.06)] px-4 py-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t('Property')}</p>
            <p className="mt-1 text-sm font-semibold">{properties[0]!.name}</p>
            <input type="hidden" name="propertyId" value={properties[0]!.id} />
          </div>
        ) : (
          <Label className="space-y-2">
            {t('Property')}
            <Select
              name="propertyId"
              required
              value={propertyId}
              onChange={(event) => setPropertyId(event.target.value)}
            >
              <option value="">{t('Choose a property')}</option>
              {properties.map((property) => (
                <option key={property.id} value={property.id}>
                  {property.name}
                </option>
              ))}
            </Select>
          </Label>
        )}
        <Label className="space-y-2">
          {t('Location / room')}
          <Select name="roomId" required disabled={!propertyId}>
            <option value="">{t('Choose a room')}</option>
            {availableRooms.map((room) => (
              <option key={room.id} value={room.id}>
                {room.label}
              </option>
            ))}
          </Select>
        </Label>
      </section>
      <fieldset className="uv-surface grid gap-4 p-5 sm:p-6">
        <legend className="sr-only">{t('What needs attention?')}</legend>
        <div>
          <h2 className="text-lg font-semibold">{t('What needs attention?')}</h2>
          <p className="text-sm text-slate-500">{t('Select a category (optional).')}</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {categories.map(({ key, icon: Icon }) => (
            <label
              key={key}
              className="cursor-pointer rounded-lg border p-3 text-center text-sm has-[:checked]:border-[rgb(var(--color-primary))] has-[:checked]:bg-[rgb(var(--color-primary)/0.08)]"
            >
              <input className="sr-only" type="radio" name="category" value={key} />
              <Icon aria-hidden="true" className="mx-auto mb-2 size-6" />
              {t(key)}
            </label>
          ))}
        </div>
      </fieldset>
      <section className="uv-surface grid gap-4 p-5 sm:p-6">
        <div>
          <h2 className="text-lg font-semibold">{t('Issue details')}</h2>
          <p className="text-sm text-slate-500">
            {t('Describe the issue so the team knows what to fix.')}
          </p>
        </div>
        <Label className="space-y-2">
          {t('Problem')}
          <Input name="title" required maxLength={200} placeholder={t('What is broken?')} />
        </Label>
        <Label className="space-y-2">
          {t('Details')}
          <Textarea
            name="description"
            className="min-h-24"
            maxLength={1950}
            placeholder={t('Add a short description (optional)')}
          />
        </Label>
      </section>
      <section className="uv-surface grid gap-4 p-5 sm:p-6">
        <fieldset className="space-y-3">
          <legend className="text-lg font-semibold">{t('Priority')}</legend>
          <p className="text-sm text-slate-500">{t('How urgently does this need attention?')}</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(['low', 'medium', 'high', 'critical'] as const).map((priority) => (
              <label
                key={priority}
                className="flex cursor-pointer items-center gap-2 rounded-lg border p-3 text-sm has-[:checked]:border-[rgb(var(--color-primary))] has-[:checked]:bg-[rgb(var(--color-primary)/0.08)]"
              >
                <input
                  type="radio"
                  name="priority"
                  value={priority}
                  defaultChecked={priority === 'medium'}
                />
                {t(priority[0]!.toUpperCase() + priority.slice(1))}
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <p className="mb-2 text-sm font-medium">{t('Photo / evidence (optional)')}</p>
          <FileUpload variant="photo" value={photos} onChange={setPhotos} maxFiles={10} />
          {photos.map((photo) => (
            <input
              key={photo.attachmentId}
              type="hidden"
              name="attachmentId"
              value={photo.attachmentId}
            />
          ))}
        </div>
      </section>
      <Button type="submit" className="w-full sm:w-auto sm:justify-self-end">
        {t('Submit maintenance issue')}
      </Button>
    </form>
  )
}
