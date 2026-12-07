/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import {
  paySubscriptionBalance,
  paySubscriptionCreem,
  paySubscriptionEpay,
  paySubscriptionStripe,
  paySubscriptionWaffoPancake,
} from '../../api'
import type { PlanRecord } from '../../types'

export interface SubscriptionEpayMethod {
  type: string
  name?: string
}

interface SubscriptionPaymentProps {
  open: boolean
  plan: PlanRecord | null
  epayMethods?: SubscriptionEpayMethod[]
  onOpenChange: (open: boolean) => void
  onPurchaseSuccess?: () => void | Promise<void>
}

export function useSubscriptionPayment(props: SubscriptionPaymentProps) {
  const { t } = useTranslation()
  const plan = props.plan?.plan
  const [paying, setPaying] = useState(false)
  const [selectedEpayMethod, setSelectedEpayMethod] = useState('')

  useEffect(() => {
    if (props.open && props.epayMethods?.length) {
      setSelectedEpayMethod(props.epayMethods[0].type)
    } else if (!props.open) {
      setSelectedEpayMethod('')
    }
  }, [props.open, props.epayMethods])

  const reportFailure = (message?: string) => {
    toast.error(
      message && message !== 'success' ? message : t('Payment request failed')
    )
  }

  const handlePayStripe = async () => {
    if (!plan) return

    setPaying(true)
    try {
      const res = await paySubscriptionStripe({ plan_id: plan.id })
      if (res.message === 'success' && res.data?.pay_link) {
        window.open(res.data.pay_link, '_blank')
        toast.success(t('Payment page opened'))
        props.onOpenChange(false)
      } else {
        reportFailure(res.message)
      }
    } catch {
      reportFailure()
    } finally {
      setPaying(false)
    }
  }

  const handlePayCreem = async () => {
    if (!plan) return

    setPaying(true)
    try {
      const res = await paySubscriptionCreem({ plan_id: plan.id })
      if (res.message === 'success' && res.data?.checkout_url) {
        window.open(res.data.checkout_url, '_blank')
        toast.success(t('Payment page opened'))
        props.onOpenChange(false)
      } else {
        reportFailure(res.message)
      }
    } catch {
      reportFailure()
    } finally {
      setPaying(false)
    }
  }

  // In-tab redirect (not window.open) — user-gesture context is lost
  // across the await, so a popup would be blocked. Same as the wallet hook.
  const handlePayWaffoPancake = async () => {
    if (!plan) return

    setPaying(true)
    try {
      const res = await paySubscriptionWaffoPancake({ plan_id: plan.id })
      if (res.message === 'success' && res.data?.checkout_url) {
        toast.success(t('Redirecting to payment page...'))
        window.location.href = res.data.checkout_url
      } else {
        reportFailure(res.message)
      }
    } catch {
      reportFailure()
    } finally {
      setPaying(false)
    }
  }

  const handlePayEpay = async () => {
    if (!plan) return

    if (!selectedEpayMethod) {
      toast.error(t('Please select a payment method'))
      return
    }

    setPaying(true)
    try {
      const res = await paySubscriptionEpay({
        plan_id: plan.id,
        payment_method: selectedEpayMethod,
      })
      if (res.message === 'success' && res.url) {
        const form = document.createElement('form')
        form.action = res.url
        form.method = 'POST'
        const isSafari =
          typeof navigator !== 'undefined' &&
          /^((?!chrome|android).)*safari/i.test(navigator.userAgent)
        if (!isSafari) {
          form.target = '_blank'
        }
        Object.entries(res.data || {}).forEach(([key, value]) => {
          const input = document.createElement('input')
          input.type = 'hidden'
          input.name = key
          input.value = String(value)
          form.appendChild(input)
        })
        document.body.appendChild(form)
        form.submit()
        document.body.removeChild(form)
        toast.success(t('Payment initiated'))
        props.onOpenChange(false)
      } else {
        reportFailure(res.message)
      }
    } catch {
      reportFailure()
    } finally {
      setPaying(false)
    }
  }

  const handlePayBalance = async () => {
    if (!plan) return

    if (plan.allow_balance_pay === false) {
      toast.error(t('This plan does not allow balance redemption'))
      return
    }

    setPaying(true)
    try {
      const res = await paySubscriptionBalance({ plan_id: plan.id })
      if (res.success) {
        toast.success(t('Subscription purchased successfully'))
        void props.onPurchaseSuccess?.()
        props.onOpenChange(false)
      } else {
        reportFailure(res.message)
      }
    } catch {
      reportFailure()
    } finally {
      setPaying(false)
    }
  }

  return {
    paying,
    selectedEpayMethod,
    setSelectedEpayMethod,
    handlePayStripe,
    handlePayCreem,
    handlePayWaffoPancake,
    handlePayEpay,
    handlePayBalance,
  }
}
