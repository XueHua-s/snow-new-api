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

interface SubscriptionPaymentProps {
  plan: PlanRecord['plan']
  epayMethods?: { type: string; name?: string }[]
  onOpenChange: (open: boolean) => void
  onPurchaseSuccess?: () => void | Promise<void>
}

export function useSubscriptionPayment(props: SubscriptionPaymentProps) {
  const { t } = useTranslation()
  const [paying, setPaying] = useState(false)
  const [selectedEpayMethod, setSelectedEpayMethod] = useState('')

  useEffect(() => {
    if (props.epayMethods?.length) {
      setSelectedEpayMethod(props.epayMethods[0].type)
    } else {
      setSelectedEpayMethod('')
    }
  }, [props.epayMethods])

  const reportFailure = (message?: string) => {
    toast.error(
      message && message !== 'success' ? message : t('Payment request failed')
    )
  }

  const handlePayStripe = async () => {
    setPaying(true)
    try {
      const res = await paySubscriptionStripe({ plan_id: props.plan.id })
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
    setPaying(true)
    try {
      const res = await paySubscriptionCreem({ plan_id: props.plan.id })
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

  // In-tab redirect (not window.open): after await, popup permission may be lost.
  const handlePayWaffoPancake = async () => {
    setPaying(true)
    try {
      const res = await paySubscriptionWaffoPancake({ plan_id: props.plan.id })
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
    if (!selectedEpayMethod) {
      toast.error(t('Please select a payment method'))
      return
    }

    setPaying(true)
    try {
      const res = await paySubscriptionEpay({
        plan_id: props.plan.id,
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
    if (props.plan.allow_balance_pay === false) {
      toast.error(t('This plan does not allow balance redemption'))
      return
    }

    setPaying(true)
    try {
      const res = await paySubscriptionBalance({ plan_id: props.plan.id })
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
