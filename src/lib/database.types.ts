
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "audit_log": {
                  Row: {
                    "action": string,"created_at": string | null,"data": Json | null,"entity": string | null,"entity_id": string | null,"id": number,"member_id": string | null,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"created_at"?: string | null,"data"?: Json | null,"entity"?: string | null,"entity_id"?: string | null,"id"?: number,"member_id"?: string | null,"tenant_id": string
                  }
                  Update: {
                    "action"?: string,"created_at"?: string | null,"data"?: Json | null,"entity"?: string | null,"entity_id"?: string | null,"id"?: number,"member_id"?: string | null,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_log_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "audit_log_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"call_attempts": {
                  Row: {
                    "archive": boolean,"callback_at": string | null,"created_at": string | null,"customer_id": string,"id": string,"member_id": string,"note": string | null,"outcome": string,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archive"?: boolean,"callback_at"?: string | null,"created_at"?: string | null,"customer_id": string,"id"?: string,"member_id": string,"note"?: string | null,"outcome": string,"tenant_id": string
                  }
                  Update: {
                    "archive"?: boolean,"callback_at"?: string | null,"created_at"?: string | null,"customer_id"?: string,"id"?: string,"member_id"?: string,"note"?: string | null,"outcome"?: string,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "call_attempts_tenant_id_customer_id_fkey"
      columns: ["tenant_id","customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["tenant_id","id"]
    },{
      foreignKeyName: "call_attempts_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "call_attempts_tenant_id_member_id_fkey"
      columns: ["tenant_id","member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["tenant_id","id"]
    }
                  ]
                },"customer_notes": {
                  Row: {
                    "created_at": string,"customer_id": string,"id": string,"member_id": string,"note": string,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"customer_id": string,"id"?: string,"member_id": string,"note": string,"tenant_id": string
                  }
                  Update: {
                    "created_at"?: string,"customer_id"?: string,"id"?: string,"member_id"?: string,"note"?: string,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "customer_notes_tenant_id_customer_id_fkey"
      columns: ["tenant_id","customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["tenant_id","id"]
    },{
      foreignKeyName: "customer_notes_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "customer_notes_tenant_id_member_id_fkey"
      columns: ["tenant_id","member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["tenant_id","id"]
    }
                  ]
                },"customers": {
                  Row: {
                    "amount": string | null,"applied_at": string | null,"appointment_day": string | null,"appointment_time": string | null,"assigned_to": string | null,"attempts_in_round": number,"birth_date": string | null,"call_status": string,"consent": boolean,"created_at": string | null,"full_name": string,"id": string,"last_note": string | null,"last_outcome": string | null,"missed_appointments": number,"next_call_at": string,"operator": string | null,"phone": string,"phone_alt": string | null,"pipeline_stage": string | null,"pool_count": number,"returned_at": string | null,"returned_reason": string | null,"revive_active": boolean,"revived_at": string | null,"revived_by": string | null,"source": string,"source_detail": string | null,"tenant_id": string,"updated_at": string | null,"_archive_eligible": boolean | null
                  }
                  ComputedFields: "_archive_eligible"
                  Insert: {
                    "amount"?: string | null,"applied_at"?: string | null,"appointment_day"?: string | null,"appointment_time"?: string | null,"assigned_to"?: string | null,"attempts_in_round"?: number,"birth_date"?: string | null,"call_status"?: string,"consent"?: boolean,"created_at"?: string | null,"full_name": string,"id"?: string,"last_note"?: string | null,"last_outcome"?: string | null,"missed_appointments"?: number,"next_call_at"?: string,"operator"?: string | null,"phone": string,"phone_alt"?: string | null,"pipeline_stage"?: string | null,"pool_count"?: number,"returned_at"?: string | null,"returned_reason"?: string | null,"revive_active"?: boolean,"revived_at"?: string | null,"revived_by"?: string | null,"source"?: string,"source_detail"?: string | null,"tenant_id": string,"updated_at"?: string | null
                  }
                  Update: {
                    "amount"?: string | null,"applied_at"?: string | null,"appointment_day"?: string | null,"appointment_time"?: string | null,"assigned_to"?: string | null,"attempts_in_round"?: number,"birth_date"?: string | null,"call_status"?: string,"consent"?: boolean,"created_at"?: string | null,"full_name"?: string,"id"?: string,"last_note"?: string | null,"last_outcome"?: string | null,"missed_appointments"?: number,"next_call_at"?: string,"operator"?: string | null,"phone"?: string,"phone_alt"?: string | null,"pipeline_stage"?: string | null,"pool_count"?: number,"returned_at"?: string | null,"returned_reason"?: string | null,"revive_active"?: boolean,"revived_at"?: string | null,"revived_by"?: string | null,"source"?: string,"source_detail"?: string | null,"tenant_id"?: string,"updated_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "customers_tenant_id_assigned_to_fkey"
      columns: ["tenant_id","assigned_to"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["tenant_id","id"]
    },{
      foreignKeyName: "customers_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"daily_assignments": {
                  Row: {
                    "created_at": string | null,"customer_id": string,"day": string,"id": string,"member_id": string,"position": number,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string | null,"customer_id": string,"day": string,"id"?: string,"member_id": string,"position": number,"tenant_id": string
                  }
                  Update: {
                    "created_at"?: string | null,"customer_id"?: string,"day"?: string,"id"?: string,"member_id"?: string,"position"?: number,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "daily_assignments_tenant_id_customer_id_fkey"
      columns: ["tenant_id","customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["tenant_id","id"]
    },{
      foreignKeyName: "daily_assignments_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "daily_assignments_tenant_id_member_id_fkey"
      columns: ["tenant_id","member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["tenant_id","id"]
    }
                  ]
                },"device_dealers": {
                  Row: {
                    "created_at": string,"created_by": string,"id": string,"is_active": boolean,"name": string,"name_norm": string | null,"note": string | null,"phone": string | null,"tenant_id": string,"updated_at": string,"updated_by": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by": string,"id"?: string,"is_active"?: boolean,"name": string,"name_norm"?: never,"note"?: string | null,"phone"?: string | null,"tenant_id": string,"updated_at"?: string,"updated_by": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"name_norm"?: never,"note"?: string | null,"phone"?: string | null,"tenant_id"?: string,"updated_at"?: string,"updated_by"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "device_dealers_tenant_id_created_by_fkey"
      columns: ["tenant_id","created_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["tenant_id","id"]
    },{
      foreignKeyName: "device_dealers_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "device_dealers_tenant_id_updated_by_fkey"
      columns: ["tenant_id","updated_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["tenant_id","id"]
    }
                  ]
                },"device_requests": {
                  Row: {
                    "arrived_at": string | null,"arrived_by": string | null,"arrived_on": string | null,"brand": string,"cancel_reason": string | null,"cancelled_at": string | null,"cancelled_by": string | null,"created_at": string,"created_by": string,"customer_id": string | null,"customer_name": string,"customer_phone": string,"dealer_id": string,"id": string,"imei": string | null,"model": string,"note": string | null,"operator": string,"reopen_reason": string | null,"reopened_at": string | null,"reopened_by": string | null,"requested_on": string,"status": string,"tenant_id": string,"updated_at": string,"updated_by": string
                  }
                  ComputedFields: never
                  Insert: {
                    "arrived_at"?: string | null,"arrived_by"?: string | null,"arrived_on"?: string | null,"brand": string,"cancel_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"created_at"?: string,"created_by": string,"customer_id"?: string | null,"customer_name": string,"customer_phone": string,"dealer_id": string,"id"?: string,"imei"?: string | null,"model": string,"note"?: string | null,"operator": string,"reopen_reason"?: string | null,"reopened_at"?: string | null,"reopened_by"?: string | null,"requested_on"?: string,"status"?: string,"tenant_id": string,"updated_at"?: string,"updated_by": string
                  }
                  Update: {
                    "arrived_at"?: string | null,"arrived_by"?: string | null,"arrived_on"?: string | null,"brand"?: string,"cancel_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"created_at"?: string,"created_by"?: string,"customer_id"?: string | null,"customer_name"?: string,"customer_phone"?: string,"dealer_id"?: string,"id"?: string,"imei"?: string | null,"model"?: string,"note"?: string | null,"operator"?: string,"reopen_reason"?: string | null,"reopened_at"?: string | null,"reopened_by"?: string | null,"requested_on"?: string,"status"?: string,"tenant_id"?: string,"updated_at"?: string,"updated_by"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "device_requests_tenant_id_arrived_by_fkey"
      columns: ["tenant_id","arrived_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["tenant_id","id"]
    },{
      foreignKeyName: "device_requests_tenant_id_cancelled_by_fkey"
      columns: ["tenant_id","cancelled_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["tenant_id","id"]
    },{
      foreignKeyName: "device_requests_tenant_id_created_by_fkey"
      columns: ["tenant_id","created_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["tenant_id","id"]
    },{
      foreignKeyName: "device_requests_tenant_id_customer_id_fkey"
      columns: ["tenant_id","customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["tenant_id","id"]
    },{
      foreignKeyName: "device_requests_tenant_id_dealer_id_fkey"
      columns: ["tenant_id","dealer_id"]
isOneToOne: false
      referencedRelation: "device_dealers"
      referencedColumns: ["tenant_id","id"]
    },{
      foreignKeyName: "device_requests_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "device_requests_tenant_id_reopened_by_fkey"
      columns: ["tenant_id","reopened_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["tenant_id","id"]
    },{
      foreignKeyName: "device_requests_tenant_id_updated_by_fkey"
      columns: ["tenant_id","updated_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["tenant_id","id"]
    }
                  ]
                },"feature_flags": {
                  Row: {
                    "audience": string,"key": string,"member_ids": (string)[],"tenant_id": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "audience"?: string,"key": string,"member_ids"?: (string)[],"tenant_id": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "audience"?: string,"key"?: string,"member_ids"?: (string)[],"tenant_id"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "feature_flags_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "feature_flags_tenant_id_updated_by_fkey"
      columns: ["tenant_id","updated_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["tenant_id","id"]
    }
                  ]
                },"members": {
                  Row: {
                    "absent_on": string | null,"accent_color": string | null,"auto_lock_minutes": number,"auto_lock_minutes_mobile": number,"created_at": string | null,"full_name": string,"id": string,"is_active": boolean,"locked_at": string | null,"notify_appointment": boolean,"notify_callback": boolean,"notify_messenger": boolean,"notify_morning": boolean,"notify_summary": boolean,"permissions": NonNullable<Json>,"pin_failed": number,"pin_hash": string | null,"pin_length": number,"role": string,"tenant_id": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "absent_on"?: string | null,"accent_color"?: string | null,"auto_lock_minutes"?: number,"auto_lock_minutes_mobile"?: number,"created_at"?: string | null,"full_name": string,"id"?: string,"is_active"?: boolean,"locked_at"?: string | null,"notify_appointment"?: boolean,"notify_callback"?: boolean,"notify_messenger"?: boolean,"notify_morning"?: boolean,"notify_summary"?: boolean,"permissions"?: NonNullable<Json>,"pin_failed"?: number,"pin_hash"?: string | null,"pin_length"?: number,"role": string,"tenant_id": string,"user_id"?: string | null
                  }
                  Update: {
                    "absent_on"?: string | null,"accent_color"?: string | null,"auto_lock_minutes"?: number,"auto_lock_minutes_mobile"?: number,"created_at"?: string | null,"full_name"?: string,"id"?: string,"is_active"?: boolean,"locked_at"?: string | null,"notify_appointment"?: boolean,"notify_callback"?: boolean,"notify_messenger"?: boolean,"notify_morning"?: boolean,"notify_summary"?: boolean,"permissions"?: NonNullable<Json>,"pin_failed"?: number,"pin_hash"?: string | null,"pin_length"?: number,"role"?: string,"tenant_id"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "members_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"messenger_attachments": {
                  Row: {
                    "created_at": string,"id": string,"kind": string,"message_id": string,"position": number,"storage_path": string | null,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"kind": string,"message_id": string,"position"?: number,"storage_path"?: string | null,"tenant_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"kind"?: string,"message_id"?: string,"position"?: number,"storage_path"?: string | null,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "messenger_attachments_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messenger_attachments_tenant_id_message_id_fkey"
      columns: ["tenant_id","message_id"]
isOneToOne: false
      referencedRelation: "messenger_messages"
      referencedColumns: ["tenant_id","id"]
    }
                  ]
                },"messenger_messages": {
                  Row: {
                    "body": string | null,"created_at": string,"direction": string,"error": string | null,"id": string,"mid": string | null,"pending_since": string,"sender_member_id": string | null,"source": string | null,"status": string,"tenant_id": string,"thread_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body"?: string | null,"created_at"?: string,"direction": string,"error"?: string | null,"id"?: string,"mid"?: string | null,"pending_since"?: string,"sender_member_id"?: string | null,"source"?: string | null,"status"?: string,"tenant_id": string,"thread_id": string
                  }
                  Update: {
                    "body"?: string | null,"created_at"?: string,"direction"?: string,"error"?: string | null,"id"?: string,"mid"?: string | null,"pending_since"?: string,"sender_member_id"?: string | null,"source"?: string | null,"status"?: string,"tenant_id"?: string,"thread_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "messenger_messages_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messenger_messages_tenant_id_sender_member_id_fkey"
      columns: ["tenant_id","sender_member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["tenant_id","id"]
    },{
      foreignKeyName: "messenger_messages_tenant_id_thread_id_fkey"
      columns: ["tenant_id","thread_id"]
isOneToOne: false
      referencedRelation: "messenger_threads"
      referencedColumns: ["tenant_id","id"]
    }
                  ]
                },"messenger_threads": {
                  Row: {
                    "created_at": string,"customer_id": string | null,"full_name": string | null,"id": string,"last_direction": string | null,"last_inbound_at": string | null,"last_message_at": string,"last_notified_at": string | null,"last_snippet": string | null,"page_id": string,"psid": string,"tenant_id": string,"unread_count": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"customer_id"?: string | null,"full_name"?: string | null,"id"?: string,"last_direction"?: string | null,"last_inbound_at"?: string | null,"last_message_at"?: string,"last_notified_at"?: string | null,"last_snippet"?: string | null,"page_id": string,"psid": string,"tenant_id": string,"unread_count"?: number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"customer_id"?: string | null,"full_name"?: string | null,"id"?: string,"last_direction"?: string | null,"last_inbound_at"?: string | null,"last_message_at"?: string,"last_notified_at"?: string | null,"last_snippet"?: string | null,"page_id"?: string,"psid"?: string,"tenant_id"?: string,"unread_count"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "messenger_threads_tenant_id_customer_id_fkey"
      columns: ["tenant_id","customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["tenant_id","id"]
    },{
      foreignKeyName: "messenger_threads_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"meta_connections": {
                  Row: {
                    "connected_at": string | null,"last_error": string | null,"last_error_at": string | null,"last_lead_at": string | null,"last_sync_at": string | null,"page_id": string,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "connected_at"?: string | null,"last_error"?: string | null,"last_error_at"?: string | null,"last_lead_at"?: string | null,"last_sync_at"?: string | null,"page_id": string,"tenant_id": string
                  }
                  Update: {
                    "connected_at"?: string | null,"last_error"?: string | null,"last_error_at"?: string | null,"last_lead_at"?: string | null,"last_sync_at"?: string | null,"page_id"?: string,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "meta_connections_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: true
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"meta_feedback_events": {
                  Row: {
                    "attempts": number,"created_at": string,"customer_id": string | null,"event_time": string,"id": string,"last_error": string | null,"leadgen_id": string,"sent_at": string | null,"signal": string,"status": string,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"created_at"?: string,"customer_id"?: string | null,"event_time"?: string,"id"?: string,"last_error"?: string | null,"leadgen_id": string,"sent_at"?: string | null,"signal": string,"status"?: string,"tenant_id": string
                  }
                  Update: {
                    "attempts"?: number,"created_at"?: string,"customer_id"?: string | null,"event_time"?: string,"id"?: string,"last_error"?: string | null,"leadgen_id"?: string,"sent_at"?: string | null,"signal"?: string,"status"?: string,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "meta_feedback_events_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"meta_leads": {
                  Row: {
                    "created_time": string | null,"customer_id": string | null,"form_id": string | null,"id": string,"leadgen_id": string,"received_at": string | null,"result": string,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_time"?: string | null,"customer_id"?: string | null,"form_id"?: string | null,"id"?: string,"leadgen_id": string,"received_at"?: string | null,"result": string,"tenant_id": string
                  }
                  Update: {
                    "created_time"?: string | null,"customer_id"?: string | null,"form_id"?: string | null,"id"?: string,"leadgen_id"?: string,"received_at"?: string | null,"result"?: string,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "meta_leads_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"notification_log": {
                  Row: {
                    "attempts": number,"claimed_at": string,"created_at": string | null,"day": string,"error": string | null,"id": number,"kind": string,"member_id": string,"ref_id": string | null,"status": string,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"claimed_at"?: string,"created_at"?: string | null,"day": string,"error"?: string | null,"id"?: number,"kind": string,"member_id": string,"ref_id"?: string | null,"status": string,"tenant_id": string
                  }
                  Update: {
                    "attempts"?: number,"claimed_at"?: string,"created_at"?: string | null,"day"?: string,"error"?: string | null,"id"?: number,"kind"?: string,"member_id"?: string,"ref_id"?: string | null,"status"?: string,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notification_log_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notification_log_tenant_id_member_id_fkey"
      columns: ["tenant_id","member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["tenant_id","id"]
    }
                  ]
                },"pipeline_events": {
                  Row: {
                    "created_at": string | null,"customer_id": string,"id": string,"member_id": string | null,"migrated": boolean,"note": string | null,"stage": string,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string | null,"customer_id": string,"id"?: string,"member_id"?: string | null,"migrated"?: boolean,"note"?: string | null,"stage": string,"tenant_id": string
                  }
                  Update: {
                    "created_at"?: string | null,"customer_id"?: string,"id"?: string,"member_id"?: string | null,"migrated"?: boolean,"note"?: string | null,"stage"?: string,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pipeline_events_tenant_id_customer_id_fkey"
      columns: ["tenant_id","customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["tenant_id","id"]
    },{
      foreignKeyName: "pipeline_events_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pipeline_events_tenant_id_member_id_fkey"
      columns: ["tenant_id","member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["tenant_id","id"]
    }
                  ]
                },"push_subscriptions": {
                  Row: {
                    "auth": string,"created_at": string,"endpoint": string,"id": string,"last_seen_at": string,"member_id": string,"p256dh": string,"tenant_id": string,"user_agent": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "auth": string,"created_at"?: string,"endpoint": string,"id"?: string,"last_seen_at"?: string,"member_id": string,"p256dh": string,"tenant_id": string,"user_agent"?: string | null
                  }
                  Update: {
                    "auth"?: string,"created_at"?: string,"endpoint"?: string,"id"?: string,"last_seen_at"?: string,"member_id"?: string,"p256dh"?: string,"tenant_id"?: string,"user_agent"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_subscriptions_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "push_subscriptions_tenant_id_member_id_fkey"
      columns: ["tenant_id","member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["tenant_id","id"]
    }
                  ]
                },"quick_replies": {
                  Row: {
                    "body": string,"created_at": string,"id": string,"position": number,"tenant_id": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"id"?: string,"position"?: number,"tenant_id": string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"id"?: string,"position"?: number,"tenant_id"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "quick_replies_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"release_note_reads": {
                  Row: {
                    "member_id": string,"note_id": string,"read_at": string,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "member_id": string,"note_id": string,"read_at"?: string,"tenant_id": string
                  }
                  Update: {
                    "member_id"?: string,"note_id"?: string,"read_at"?: string,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "release_note_reads_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "release_note_reads_tenant_id_member_id_fkey"
      columns: ["tenant_id","member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["tenant_id","id"]
    }
                  ]
                },"stock_categories": {
                  Row: {
                    "created_at": string,"id": string,"is_active": boolean,"name": string,"name_norm": string | null,"sort": number,"tenant_id": string,"tracking": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"name": string,"name_norm"?: never,"sort"?: number,"tenant_id": string,"tracking": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"name_norm"?: never,"sort"?: number,"tenant_id"?: string,"tracking"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_categories_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_categories_tenant_id_updated_by_fkey"
      columns: ["tenant_id","updated_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["tenant_id","id"]
    }
                  ]
                },"stock_category_fields": {
                  Row: {
                    "category_id": string,"created_at": string,"id": string,"is_active": boolean,"key": string,"label": string,"label_norm": string | null,"level": string,"options": (string)[],"required": boolean,"sort": number,"tenant_id": string,"type": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "category_id": string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"key": string,"label": string,"label_norm"?: never,"level": string,"options"?: (string)[],"required"?: boolean,"sort"?: number,"tenant_id": string,"type": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "category_id"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"key"?: string,"label"?: string,"label_norm"?: never,"level"?: string,"options"?: (string)[],"required"?: boolean,"sort"?: number,"tenant_id"?: string,"type"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_category_fields_tenant_id_category_id_fkey"
      columns: ["tenant_id","category_id"]
isOneToOne: false
      referencedRelation: "stock_categories"
      referencedColumns: ["tenant_id","id"]
    },{
      foreignKeyName: "stock_category_fields_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_category_fields_tenant_id_updated_by_fkey"
      columns: ["tenant_id","updated_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["tenant_id","id"]
    }
                  ]
                },"stock_movements": {
                  Row: {
                    "created_at": string,"created_by": string,"id": number,"kind": string,"product_id": string,"qty_delta": number,"ref_id": string,"ref_type": string,"tenant_id": string,"unit_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by": string,"id"?: never,"kind": string,"product_id": string,"qty_delta": number,"ref_id": string,"ref_type": string,"tenant_id": string,"unit_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"id"?: never,"kind"?: string,"product_id"?: string,"qty_delta"?: number,"ref_id"?: string,"ref_type"?: string,"tenant_id"?: string,"unit_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_movements_tenant_id_created_by_fkey"
      columns: ["tenant_id","created_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["tenant_id","id"]
    },{
      foreignKeyName: "stock_movements_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_movements_tenant_id_product_id_fkey"
      columns: ["tenant_id","product_id"]
isOneToOne: false
      referencedRelation: "stock_products"
      referencedColumns: ["tenant_id","id"]
    },{
      foreignKeyName: "stock_movements_tenant_id_unit_id_fkey"
      columns: ["tenant_id","unit_id"]
isOneToOne: false
      referencedRelation: "stock_units"
      referencedColumns: ["tenant_id","id"]
    }
                  ]
                },"stock_parties": {
                  Row: {
                    "created_at": string,"id": string,"is_active": boolean,"kind": string,"name": string,"name_norm": string | null,"note": string | null,"phone": string | null,"tenant_id": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"kind": string,"name": string,"name_norm"?: never,"note"?: string | null,"phone"?: string | null,"tenant_id": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"kind"?: string,"name"?: string,"name_norm"?: never,"note"?: string | null,"phone"?: string | null,"tenant_id"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_parties_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_parties_tenant_id_updated_by_fkey"
      columns: ["tenant_id","updated_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["tenant_id","id"]
    }
                  ]
                },"stock_products": {
                  Row: {
                    "attrs": NonNullable<Json>,"avg_cost": number,"brand": string,"brand_norm": string | null,"category_id": string,"created_at": string,"id": string,"is_active": boolean,"model": string,"model_norm": string | null,"qty_on_hand": number,"search_norm": string | null,"tenant_id": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "attrs"?: NonNullable<Json>,"avg_cost"?: number,"brand": string,"brand_norm"?: never,"category_id": string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"model": string,"model_norm"?: never,"qty_on_hand"?: number,"search_norm"?: never,"tenant_id": string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "attrs"?: NonNullable<Json>,"avg_cost"?: number,"brand"?: string,"brand_norm"?: never,"category_id"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"model"?: string,"model_norm"?: never,"qty_on_hand"?: number,"search_norm"?: never,"tenant_id"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_products_tenant_id_category_id_fkey"
      columns: ["tenant_id","category_id"]
isOneToOne: false
      referencedRelation: "stock_categories"
      referencedColumns: ["tenant_id","id"]
    },{
      foreignKeyName: "stock_products_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_products_tenant_id_updated_by_fkey"
      columns: ["tenant_id","updated_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["tenant_id","id"]
    }
                  ]
                },"stock_purchase_lines": {
                  Row: {
                    "id": string,"position": number,"prev_avg_cost": number | null,"prev_qty": number | null,"prev_unit": Json | null,"product_id": string,"purchase_id": string,"qty": number,"tenant_id": string,"unit_cost": number,"unit_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"position": number,"prev_avg_cost"?: number | null,"prev_qty"?: number | null,"prev_unit"?: Json | null,"product_id": string,"purchase_id": string,"qty": number,"tenant_id": string,"unit_cost": number,"unit_id"?: string | null
                  }
                  Update: {
                    "id"?: string,"position"?: number,"prev_avg_cost"?: number | null,"prev_qty"?: number | null,"prev_unit"?: Json | null,"product_id"?: string,"purchase_id"?: string,"qty"?: number,"tenant_id"?: string,"unit_cost"?: number,"unit_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_purchase_lines_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_purchase_lines_tenant_id_product_id_fkey"
      columns: ["tenant_id","product_id"]
isOneToOne: false
      referencedRelation: "stock_products"
      referencedColumns: ["tenant_id","id"]
    },{
      foreignKeyName: "stock_purchase_lines_tenant_id_purchase_id_fkey"
      columns: ["tenant_id","purchase_id"]
isOneToOne: false
      referencedRelation: "stock_purchases"
      referencedColumns: ["tenant_id","id"]
    },{
      foreignKeyName: "stock_purchase_lines_tenant_id_unit_id_fkey"
      columns: ["tenant_id","unit_id"]
isOneToOne: false
      referencedRelation: "stock_units"
      referencedColumns: ["tenant_id","id"]
    }
                  ]
                },"stock_purchases": {
                  Row: {
                    "cancel_reason": string | null,"cancelled_at": string | null,"cancelled_by": string | null,"created_at": string,"created_by": string,"customer_id": string | null,"customer_name": string | null,"customer_phone": string | null,"id": string,"installment_months": number | null,"installment_total": number | null,"note": string | null,"operator": string | null,"party_id": string | null,"payment_method": string,"purchased_on": string,"source": string,"status": string,"tenant_id": string,"total": number
                  }
                  ComputedFields: never
                  Insert: {
                    "cancel_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"created_at"?: string,"created_by": string,"customer_id"?: string | null,"customer_name"?: string | null,"customer_phone"?: string | null,"id"?: string,"installment_months"?: number | null,"installment_total"?: number | null,"note"?: string | null,"operator"?: string | null,"party_id"?: string | null,"payment_method": string,"purchased_on"?: string,"source": string,"status"?: string,"tenant_id": string,"total"?: number
                  }
                  Update: {
                    "cancel_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"created_at"?: string,"created_by"?: string,"customer_id"?: string | null,"customer_name"?: string | null,"customer_phone"?: string | null,"id"?: string,"installment_months"?: number | null,"installment_total"?: number | null,"note"?: string | null,"operator"?: string | null,"party_id"?: string | null,"payment_method"?: string,"purchased_on"?: string,"source"?: string,"status"?: string,"tenant_id"?: string,"total"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_purchases_tenant_id_cancelled_by_fkey"
      columns: ["tenant_id","cancelled_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["tenant_id","id"]
    },{
      foreignKeyName: "stock_purchases_tenant_id_created_by_fkey"
      columns: ["tenant_id","created_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["tenant_id","id"]
    },{
      foreignKeyName: "stock_purchases_tenant_id_customer_id_fkey"
      columns: ["tenant_id","customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["tenant_id","id"]
    },{
      foreignKeyName: "stock_purchases_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_purchases_tenant_id_party_id_fkey"
      columns: ["tenant_id","party_id"]
isOneToOne: false
      referencedRelation: "stock_parties"
      referencedColumns: ["tenant_id","id"]
    }
                  ]
                },"stock_sale_lines": {
                  Row: {
                    "id": string,"position": number,"product_id": string,"purchase_id": string | null,"qty": number,"sale_id": string,"tenant_id": string,"unit_cost": number,"unit_id": string | null,"unit_price": number
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"position": number,"product_id": string,"purchase_id"?: string | null,"qty": number,"sale_id": string,"tenant_id": string,"unit_cost": number,"unit_id"?: string | null,"unit_price": number
                  }
                  Update: {
                    "id"?: string,"position"?: number,"product_id"?: string,"purchase_id"?: string | null,"qty"?: number,"sale_id"?: string,"tenant_id"?: string,"unit_cost"?: number,"unit_id"?: string | null,"unit_price"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_sale_lines_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_sale_lines_tenant_id_product_id_fkey"
      columns: ["tenant_id","product_id"]
isOneToOne: false
      referencedRelation: "stock_products"
      referencedColumns: ["tenant_id","id"]
    },{
      foreignKeyName: "stock_sale_lines_tenant_id_purchase_id_fkey"
      columns: ["tenant_id","purchase_id"]
isOneToOne: false
      referencedRelation: "stock_purchases"
      referencedColumns: ["tenant_id","id"]
    },{
      foreignKeyName: "stock_sale_lines_tenant_id_sale_id_fkey"
      columns: ["tenant_id","sale_id"]
isOneToOne: false
      referencedRelation: "stock_sales"
      referencedColumns: ["tenant_id","id"]
    },{
      foreignKeyName: "stock_sale_lines_tenant_id_unit_id_fkey"
      columns: ["tenant_id","unit_id"]
isOneToOne: false
      referencedRelation: "stock_units"
      referencedColumns: ["tenant_id","id"]
    }
                  ]
                },"stock_sales": {
                  Row: {
                    "buyer_kind": string,"cancel_reason": string | null,"cancelled_at": string | null,"cancelled_by": string | null,"created_at": string,"created_by": string,"customer_id": string | null,"customer_name": string | null,"customer_phone": string | null,"id": string,"note": string | null,"party_id": string | null,"payment_method": string,"retail_name": string | null,"retail_phone": string | null,"sold_on": string,"status": string,"tenant_id": string,"total": number
                  }
                  ComputedFields: never
                  Insert: {
                    "buyer_kind": string,"cancel_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"created_at"?: string,"created_by": string,"customer_id"?: string | null,"customer_name"?: string | null,"customer_phone"?: string | null,"id"?: string,"note"?: string | null,"party_id"?: string | null,"payment_method": string,"retail_name"?: string | null,"retail_phone"?: string | null,"sold_on"?: string,"status"?: string,"tenant_id": string,"total"?: number
                  }
                  Update: {
                    "buyer_kind"?: string,"cancel_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"created_at"?: string,"created_by"?: string,"customer_id"?: string | null,"customer_name"?: string | null,"customer_phone"?: string | null,"id"?: string,"note"?: string | null,"party_id"?: string | null,"payment_method"?: string,"retail_name"?: string | null,"retail_phone"?: string | null,"sold_on"?: string,"status"?: string,"tenant_id"?: string,"total"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_sales_tenant_id_cancelled_by_fkey"
      columns: ["tenant_id","cancelled_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["tenant_id","id"]
    },{
      foreignKeyName: "stock_sales_tenant_id_created_by_fkey"
      columns: ["tenant_id","created_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["tenant_id","id"]
    },{
      foreignKeyName: "stock_sales_tenant_id_customer_id_fkey"
      columns: ["tenant_id","customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["tenant_id","id"]
    },{
      foreignKeyName: "stock_sales_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_sales_tenant_id_party_id_fkey"
      columns: ["tenant_id","party_id"]
isOneToOne: false
      referencedRelation: "stock_parties"
      referencedColumns: ["tenant_id","id"]
    }
                  ]
                },"stock_units": {
                  Row: {
                    "attrs": NonNullable<Json>,"cost": number,"created_at": string,"id": string,"last_purchase_id": string | null,"product_id": string,"serial": string,"serial2": string | null,"status": string,"tenant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attrs"?: NonNullable<Json>,"cost"?: number,"created_at"?: string,"id"?: string,"last_purchase_id"?: string | null,"product_id": string,"serial": string,"serial2"?: string | null,"status"?: string,"tenant_id": string,"updated_at"?: string
                  }
                  Update: {
                    "attrs"?: NonNullable<Json>,"cost"?: number,"created_at"?: string,"id"?: string,"last_purchase_id"?: string | null,"product_id"?: string,"serial"?: string,"serial2"?: string | null,"status"?: string,"tenant_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "stock_units_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "stock_units_tenant_id_last_purchase_id_fkey"
      columns: ["tenant_id","last_purchase_id"]
isOneToOne: false
      referencedRelation: "stock_purchases"
      referencedColumns: ["tenant_id","id"]
    },{
      foreignKeyName: "stock_units_tenant_id_product_id_fkey"
      columns: ["tenant_id","product_id"]
isOneToOne: false
      referencedRelation: "stock_products"
      referencedColumns: ["tenant_id","id"]
    }
                  ]
                },"tenant_settings": {
                  Row: {
                    "appointment_lead_minutes": number,"birthday_notice_days": number,"brand_color": string,"brand_name": string,"claim_limit": number,"device_delay_days": number,"distribution_hour": number,"distribution_minute": number,"distribution_mode": string,"logo_url": string | null,"max_attempts": number,"max_rounds": number,"missed_daily_cap": number,"pool_wait_days": number,"push_enabled": boolean,"summary_hour": number,"summary_minute": number,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "appointment_lead_minutes"?: number,"birthday_notice_days"?: number,"brand_color"?: string,"brand_name"?: string,"claim_limit"?: number,"device_delay_days"?: number,"distribution_hour"?: number,"distribution_minute"?: number,"distribution_mode"?: string,"logo_url"?: string | null,"max_attempts"?: number,"max_rounds"?: number,"missed_daily_cap"?: number,"pool_wait_days"?: number,"push_enabled"?: boolean,"summary_hour"?: number,"summary_minute"?: number,"tenant_id": string
                  }
                  Update: {
                    "appointment_lead_minutes"?: number,"birthday_notice_days"?: number,"brand_color"?: string,"brand_name"?: string,"claim_limit"?: number,"device_delay_days"?: number,"distribution_hour"?: number,"distribution_minute"?: number,"distribution_mode"?: string,"logo_url"?: string | null,"max_attempts"?: number,"max_rounds"?: number,"missed_daily_cap"?: number,"pool_wait_days"?: number,"push_enabled"?: boolean,"summary_hour"?: number,"summary_minute"?: number,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tenant_settings_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: true
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"tenants": {
                  Row: {
                    "created_at": string | null,"id": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string | null,"id"?: string,"name": string
                  }
                  Update: {
                    "created_at"?: string | null,"id"?: string,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "_archive_eligible":
{ Args: { "c": Omit<Database["public"]['Tables']["customers"]['Row'], Database["public"]['Tables']["customers"]['ComputedFields']> }; Returns: boolean
                           },
"_assert_unlocked":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"_audit":
{ Args: { "p_action": string,"p_data": Json,"p_entity": string,"p_entity_id": string,"p_member": string,"p_tenant": string }; Returns: undefined
                           },
"_call_meta_sync":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"_call_notify":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"_can_manage":
{ Args: { "c": Omit<Database["public"]['Tables']["customers"]['Row'], Database["public"]['Tables']["customers"]['ComputedFields']>,"m": Omit<Database["public"]['Tables']["members"]['Row'], Database["public"]['Tables']["members"]['ComputedFields']> }; Returns: boolean
                           },
"_can_view":
{ Args: { "c": Omit<Database["public"]['Tables']["customers"]['Row'], Database["public"]['Tables']["customers"]['ComputedFields']>,"m": Omit<Database["public"]['Tables']["members"]['Row'], Database["public"]['Tables']["members"]['ComputedFields']> }; Returns: boolean
                           },
"_can_work":
{ Args: { "c": Omit<Database["public"]['Tables']["customers"]['Row'], Database["public"]['Tables']["customers"]['ComputedFields']>,"m": Omit<Database["public"]['Tables']["members"]['Row'], Database["public"]['Tables']["members"]['ComputedFields']> }; Returns: boolean
                           },
"_delete_customer_core":
{ Args: { "p_actor": Omit<Database["public"]['Tables']["members"]['Row'], Database["public"]['Tables']["members"]['ComputedFields']>,"p_customer": string,"p_reason": string }; Returns: undefined
                           },
"_device_imei":
{ Args: { "p": string }; Returns: string
                           },
"_device_imei_free":
{ Args: { "p_except": string,"p_imei": string,"p_tenant": string }; Returns: undefined
                           },
"_device_like":
{ Args: { "p": string }; Returns: string
                           },
"_device_reason":
{ Args: { "p": string }; Returns: string
                           },
"_distribute_day_for":
{ Args: { "p_day": string,"p_tenant": string }; Returns: number
                           },
"_feature_allows":
{ Args: { "p_key": string,"p_member": string,"p_tenant": string }; Returns: boolean
                           },
"_has_perm":
{ Args: { "m": Omit<Database["public"]['Tables']["members"]['Row'], Database["public"]['Tables']["members"]['ComputedFields']>,"p_perm": string }; Returns: boolean
                           },
"_huni_v2_migrate":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"_ingest_customer_row":
{ Args: { "p_applied_at": string,"p_birth_date": string,"p_full_name": string,"p_member": string,"p_note": string,"p_operator": string,"p_phone": string,"p_phone_alt": string,"p_source": string,"p_source_detail": string,"p_tenant": string }; Returns: Json
                           },
"_lost_customer_rows":
{ Args: { "p_tenant": string }; Returns: {
              "category": string,"customer_id": string
            }[]
                           },
"_messenger_add_attachment":
{ Args: { "p_kind": string,"p_message": string,"p_position": number,"p_storage_path"?: string }; Returns: string
                           },
"_messenger_ingest":
{ Args: { "p_attachment_kinds"?: (string)[],"p_count_unread"?: boolean,"p_direction": string,"p_mid": string,"p_name"?: string,"p_page_id": string,"p_psid": string,"p_ringo_message"?: string,"p_sent_at": string,"p_text": string }; Returns: Json
                           },
"_messenger_member":
{ Args: Record<PropertyKey, never>; Returns: {
              "absent_on": string | null,
"accent_color": string | null,
"auto_lock_minutes": number,
"auto_lock_minutes_mobile": number,
"created_at": string | null,
"full_name": string,
"id": string,
"is_active": boolean,
"locked_at": string | null,
"notify_appointment": boolean,
"notify_callback": boolean,
"notify_messenger": boolean,
"notify_morning": boolean,
"notify_summary": boolean,
"permissions": NonNullable<Json>,
"pin_failed": number,
"pin_hash": string | null,
"pin_length": number,
"role": string,
"tenant_id": string,
"user_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "members"
        isOneToOne: true
        isSetofReturn: false
      } },
"_messenger_push_targets":
{ Args: { "p_tenant": string }; Returns: {
              "member_id": string
            }[]
                           },
"_messenger_snippet":
{ Args: { "p_kinds": (string)[],"p_text": string }; Returns: string
                           },
"_meta_salvage_phone":
{ Args: { "p": string }; Returns: string
                           },
"_meta_signal":
{ Args: { "p_stage": string,"p_status": string }; Returns: string
                           } |
{ Args: { "p_last_outcome": string,"p_stage": string,"p_status": string }; Returns: string
                           },
"_move_open_work":
{ Args: { "p_day": string,"p_from": string,"p_tenant": string,"p_to": (string)[] }; Returns: number
                           },
"_name_initials":
{ Args: { "p": string }; Returns: string
                           },
"_normalize_operator":
{ Args: { "p": string }; Returns: string
                           },
"_notification_claim":
{ Args: { "p_day": string,"p_kind": string,"p_member": string,"p_ref_id"?: string,"p_tenant": string }; Returns: number
                           },
"_notification_done":
{ Args: { "p_day": string,"p_kind": string,"p_member": string,"p_ref_id"?: string }; Returns: boolean
                           },
"_notification_finish":
{ Args: { "p_error": string,"p_id": number,"p_status": string }; Returns: undefined
                           },
"_notification_since":
{ Args: { "p_kind": string,"p_ref_id": string }; Returns: string
                           },
"_notification_targets":
{ Args: { "p_now": string }; Returns: {
              "kind": string,"member_id": string,"payload": Json,"ref_id": string,"tenant_id": string
            }[]
                           },
"_open_claim_count":
{ Args: { "p_member": string,"p_tenant": string }; Returns: number
                           },
"_pin_is_weak":
{ Args: { "p": string }; Returns: boolean
                           },
"_push_name":
{ Args: { "p_full_name": string }; Returns: Json
                           },
"_reassign_core":
{ Args: { "p_actor": Omit<Database["public"]['Tables']["members"]['Row'], Database["public"]['Tables']["members"]['ComputedFields']>,"p_customer": string,"p_target": Omit<Database["public"]['Tables']["members"]['Row'], Database["public"]['Tables']["members"]['ComputedFields']> }; Returns: {
              "amount": string | null,
"applied_at": string | null,
"appointment_day": string | null,
"appointment_time": string | null,
"assigned_to": string | null,
"attempts_in_round": number,
"birth_date": string | null,
"call_status": string,
"consent": boolean,
"created_at": string | null,
"full_name": string,
"id": string,
"last_note": string | null,
"last_outcome": string | null,
"missed_appointments": number,
"next_call_at": string,
"operator": string | null,
"phone": string,
"phone_alt": string | null,
"pipeline_stage": string | null,
"pool_count": number,
"returned_at": string | null,
"returned_reason": string | null,
"revive_active": boolean,
"revived_at": string | null,
"revived_by": string | null,
"source": string,
"source_detail": string | null,
"tenant_id": string,
"updated_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "customers"
        isOneToOne: true
        isSetofReturn: false
      } },
"_recipients":
{ Args: { "p_day": string,"p_exclude"?: string,"p_tenant": string }; Returns: {
              "full_name": string,"id": string
            }[]
                           },
"_release_to_queue":
{ Args: { "p_customers": (string)[],"p_tenant": string }; Returns: number
                           },
"_report_range":
{ Args: { "p_from": string,"p_member": string,"p_tenant": string,"p_to": string }; Returns: Json
                           },
"_scheduled_distribution_at":
{ Args: { "p_now": string }; Returns: number
                           },
"_stock_amount":
{ Args: { "p": Json,"p_label": string,"p_positive": boolean }; Returns: number
                           },
"_stock_check_serial":
{ Args: { "p_prefix": string,"p_serial": string,"p_serial2": string,"p_tracking": string }; Returns: undefined
                           },
"_stock_code":
{ Args: { "p": string }; Returns: string
                           },
"_stock_date":
{ Args: { "p": string,"p_label": string }; Returns: string
                           },
"_stock_imei_valid":
{ Args: { "p": string }; Returns: boolean
                           },
"_stock_int":
{ Args: { "p": Json,"p_label": string,"p_max": number,"p_min": number }; Returns: number
                           },
"_stock_items_summary":
{ Args: { "p_items": Json }; Returns: string
                           },
"_stock_lock":
{ Args: { "p_tenant": string }; Returns: undefined
                           },
"_stock_member":
{ Args: Record<PropertyKey, never>; Returns: {
              "absent_on": string | null,
"accent_color": string | null,
"auto_lock_minutes": number,
"auto_lock_minutes_mobile": number,
"created_at": string | null,
"full_name": string,
"id": string,
"is_active": boolean,
"locked_at": string | null,
"notify_appointment": boolean,
"notify_callback": boolean,
"notify_messenger": boolean,
"notify_morning": boolean,
"notify_summary": boolean,
"permissions": NonNullable<Json>,
"pin_failed": number,
"pin_hash": string | null,
"pin_length": number,
"role": string,
"tenant_id": string,
"user_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "members"
        isOneToOne: true
        isSetofReturn: false
      } },
"_stock_norm":
{ Args: { "p": string }; Returns: string
                           },
"_stock_tx_items":
{ Args: { "p_id": string,"p_kind": string }; Returns: Json
                           },
"_stock_uuid":
{ Args: { "p": string }; Returns: string
                           },
"_stock_validate_attrs":
{ Args: { "p_attrs": Json,"p_category": string,"p_level": string }; Returns: Json
                           },
"add_customer_note":
{ Args: { "p_customer": string,"p_note": string }; Returns: {
              "created_at": string,
"customer_id": string,
"id": string,
"member_id": string,
"note": string,
"tenant_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "customer_notes"
        isOneToOne: true
        isSetofReturn: false
      } },
"anonymize_member":
{ Args: { "p_member": string }; Returns: string
                           },
"archive_list":
{ Args: { "p_from"?: string,"p_limit"?: number,"p_offset"?: number,"p_operator"?: string,"p_outcome"?: string,"p_q"?: string,"p_sort"?: string,"p_to"?: string }; Returns: Json
                           },
"auth_assigned_today":
{ Args: { "p_customer": string }; Returns: boolean
                           },
"auth_can_view_customer":
{ Args: { "p_customer": string }; Returns: boolean
                           },
"auth_has_perm":
{ Args: { "p_perm": string }; Returns: boolean
                           },
"auth_is_manager":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"auth_member_id":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"auth_tenant_id":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"auth_unlocked":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"birthday_in_year":
{ Args: { "p_birth": string,"p_year": number }; Returns: string
                           },
"birthday_next":
{ Args: { "p_birth": string,"p_from": string }; Returns: string
                           },
"claim_archive_customers":
{ Args: { "p_customers": (string)[] }; Returns: Json
                           },
"claim_next":
{ Args: Record<PropertyKey, never>; Returns: {
              "amount": string | null,
"applied_at": string | null,
"appointment_day": string | null,
"appointment_time": string | null,
"assigned_to": string | null,
"attempts_in_round": number,
"birth_date": string | null,
"call_status": string,
"consent": boolean,
"created_at": string | null,
"full_name": string,
"id": string,
"last_note": string | null,
"last_outcome": string | null,
"missed_appointments": number,
"next_call_at": string,
"operator": string | null,
"phone": string,
"phone_alt": string | null,
"pipeline_stage": string | null,
"pool_count": number,
"returned_at": string | null,
"returned_reason": string | null,
"revive_active": boolean,
"revived_at": string | null,
"revived_by": string | null,
"source": string,
"source_detail": string | null,
"tenant_id": string,
"updated_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "customers"
        isOneToOne: true
        isSetofReturn: false
      } },
"claim_queue_status":
{ Args: Record<PropertyKey, never>; Returns: {
              "claim_limit": number,"mode": string,"open_count": number,"waiting": number
            }[]
                           },
"current_member":
{ Args: Record<PropertyKey, never>; Returns: {
              "absent_on": string | null,
"accent_color": string | null,
"auto_lock_minutes": number,
"auto_lock_minutes_mobile": number,
"created_at": string | null,
"full_name": string,
"id": string,
"is_active": boolean,
"locked_at": string | null,
"notify_appointment": boolean,
"notify_callback": boolean,
"notify_messenger": boolean,
"notify_morning": boolean,
"notify_summary": boolean,
"permissions": NonNullable<Json>,
"pin_failed": number,
"pin_hash": string | null,
"pin_length": number,
"role": string,
"tenant_id": string,
"user_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "members"
        isOneToOne: true
        isSetofReturn: false
      } },
"day_summary":
{ Args: { "p_day"?: string }; Returns: {
              "appointments": number,"assigned": number,"done": number,"full_name": string,"member_id": string,"reached": number,"retries": number
            }[]
                           },
"deactivate_member":
{ Args: { "p_member": string }; Returns: number
                           },
"delete_all_customers":
{ Args: { "p_expected": number }; Returns: number
                           },
"delete_customer":
{ Args: { "p_customer": string,"p_reason"?: string }; Returns: undefined
                           },
"delete_customers":
{ Args: { "p_customers": (string)[] }; Returns: number
                           },
"device_cancel_request":
{ Args: { "p_id": string,"p_reason": string }; Returns: Json
                           },
"device_catalog_suggest":
{ Args: { "p_q": string }; Returns: {
              "brand": string,"model": string
            }[]
                           },
"device_customer_lookup":
{ Args: { "p_q": string }; Returns: {
              "full_name": string,"id": string,"phone": string
            }[]
                           },
"device_list":
{ Args: { "p_customer"?: string,"p_dealer"?: string,"p_filter"?: string,"p_limit"?: number,"p_offset"?: number,"p_q"?: string }; Returns: {
              "arrived_at": string | null,"arrived_by_name": string | null,"arrived_on": string | null,"brand": string,"can_view_customer": boolean,"cancel_reason": string | null,"cancelled_at": string | null,"cancelled_by_name": string | null,"created_at": string,"created_by_name": string | null,"customer_id": string | null,"customer_name": string,"customer_phone": string,"days_waiting": number | null,"dealer_id": string,"dealer_is_active": boolean,"dealer_name": string,"dealer_phone": string | null,"id": string,"imei": string | null,"is_overdue": boolean,"model": string,"note": string | null,"operator": string,"reopen_reason": string | null,"reopened_at": string | null,"reopened_by_name": string | null,"requested_on": string,"status": string,"total_count": number,"updated_at": string
            }[]
                           },
"device_mark_arrived":
{ Args: { "p_arrived_on": string | null,"p_id": string,"p_imei"?: string | null }; Returns: Json
                           },
"device_overdue_count":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"device_reopen_request":
{ Args: { "p_id": string,"p_reason": string }; Returns: Json
                           },
"device_save_dealer":
{ Args: { "p": Json }; Returns: Json
                           },
"device_save_request":
{ Args: { "p": Json }; Returns: Json
                           },
"distribute_day":
{ Args: { "p_day"?: string }; Returns: number
                           },
"has_feature":
{ Args: { "p_key": string }; Returns: boolean
                           },
"import_customers":
{ Args: { "p_rows": Json,"p_source_detail": string }; Returns: Json
                           },
"ingest_meta_lead":
{ Args: { "p_tenant": string,"p_leadgen_id": string,"p_form_id": string | null,"p_created_time": string | null,"p_full_name": string | null,"p_phone": string | null,"p_note": string | null,"p_source_detail": string | null,"p_operator"?: string | null,"p_phone_alt"?: string | null,"p_amount"?: string | null }; Returns: Json
                           },
"list_pool":
{ Args: Record<PropertyKey, never>; Returns: {
              "full_name": string,"id": string,"last_member_name": string,"last_outcome": string,"next_call_at": string,"operator": string,"pool_count": number
            }[]
                           },
"lock_me":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"lock_status":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"log_call":
{ Args: { "p_appointment_day"?: string,"p_appointment_time"?: string,"p_callback_at"?: string,"p_customer": string,"p_note"?: string,"p_outcome": string }; Returns: {
              "amount": string | null,
"applied_at": string | null,
"appointment_day": string | null,
"appointment_time": string | null,
"assigned_to": string | null,
"attempts_in_round": number,
"birth_date": string | null,
"call_status": string,
"consent": boolean,
"created_at": string | null,
"full_name": string,
"id": string,
"last_note": string | null,
"last_outcome": string | null,
"missed_appointments": number,
"next_call_at": string,
"operator": string | null,
"phone": string,
"phone_alt": string | null,
"pipeline_stage": string | null,
"pool_count": number,
"returned_at": string | null,
"returned_reason": string | null,
"revive_active": boolean,
"revived_at": string | null,
"revived_by": string | null,
"source": string,
"source_detail": string | null,
"tenant_id": string,
"updated_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "customers"
        isOneToOne: true
        isSetofReturn: false
      } },
"log_export":
{ Args: { "p_filters"?: Json,"p_kind": string,"p_rows": number }; Returns: undefined
                           },
"login_branding":
{ Args: Record<PropertyKey, never>; Returns: {
              "brand_color": string,"brand_name": string,"logo_url": string
            }[]
                           },
"lost_customers":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"mark_absent":
{ Args: { "p_day"?: string,"p_member": string }; Returns: number
                           },
"mark_release_note_read":
{ Args: { "p_note": string }; Returns: undefined
                           },
"messenger_add_customer":
{ Args: { "p_appointment_day"?: string,"p_appointment_time"?: string,"p_full_name": string,"p_phone": string,"p_thread": string }; Returns: {
              "amount": string | null,
"applied_at": string | null,
"appointment_day": string | null,
"appointment_time": string | null,
"assigned_to": string | null,
"attempts_in_round": number,
"birth_date": string | null,
"call_status": string,
"consent": boolean,
"created_at": string | null,
"full_name": string,
"id": string,
"last_note": string | null,
"last_outcome": string | null,
"missed_appointments": number,
"next_call_at": string,
"operator": string | null,
"phone": string,
"phone_alt": string | null,
"pipeline_stage": string | null,
"pool_count": number,
"returned_at": string | null,
"returned_reason": string | null,
"revive_active": boolean,
"revived_at": string | null,
"revived_by": string | null,
"source": string,
"source_detail": string | null,
"tenant_id": string,
"updated_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "customers"
        isOneToOne: true
        isSetofReturn: false
      } },
"messenger_complete_send":
{ Args: { "p_error"?: string,"p_message": string,"p_mid": string,"p_ok": boolean }; Returns: {
              "body": string | null,
"created_at": string,
"direction": string,
"error": string | null,
"id": string,
"mid": string | null,
"pending_since": string,
"sender_member_id": string | null,
"source": string | null,
"status": string,
"tenant_id": string,
"thread_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "messenger_messages"
        isOneToOne: true
        isSetofReturn: false
      } },
"messenger_link_customer":
{ Args: { "p_customer": string,"p_thread": string }; Returns: {
              "created_at": string,
"customer_id": string | null,
"full_name": string | null,
"id": string,
"last_direction": string | null,
"last_inbound_at": string | null,
"last_message_at": string,
"last_notified_at": string | null,
"last_snippet": string | null,
"page_id": string,
"psid": string,
"tenant_id": string,
"unread_count": number,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "messenger_threads"
        isOneToOne: true
        isSetofReturn: false
      } },
"messenger_mark_read":
{ Args: { "p_thread": string }; Returns: undefined
                           },
"messenger_prepare_send":
{ Args: { "p_text": string,"p_thread": string }; Returns: Json
                           },
"messenger_retry_send":
{ Args: { "p_message": string }; Returns: Json
                           },
"messenger_unlink_customer":
{ Args: { "p_thread": string }; Returns: {
              "created_at": string,
"customer_id": string | null,
"full_name": string | null,
"id": string,
"last_direction": string | null,
"last_inbound_at": string | null,
"last_message_at": string,
"last_notified_at": string | null,
"last_snippet": string | null,
"page_id": string,
"psid": string,
"tenant_id": string,
"unread_count": number,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "messenger_threads"
        isOneToOne: true
        isSetofReturn: false
      } },
"meta_connect_for":
{ Args: { "p_page_id": string,"p_tenant": string }; Returns: undefined
                           },
"meta_connections_list":
{ Args: Record<PropertyKey, never>; Returns: {
              "last_sync_at": string,"page_id": string,"tenant_id": string
            }[]
                           },
"meta_record_status":
{ Args: { "p_tenant": string,"p_ok": boolean,"p_error"?: string | null,"p_synced"?: boolean }; Returns: undefined
                           },
"meta_status":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"meta_tenant_for_page":
{ Args: { "p_page_id": string }; Returns: string
                           },
"normalize_tr_phone":
{ Args: { "p": string }; Returns: string
                           },
"push_status":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"push_subscribe":
{ Args: { "p_auth": string,"p_endpoint": string,"p_p256dh": string,"p_user_agent"?: string }; Returns: undefined
                           },
"push_team_status":
{ Args: Record<PropertyKey, never>; Returns: {
              "devices": number,"full_name": string,"member_id": string,"notify_appointment": boolean,"notify_callback": boolean
            }[]
                           },
"push_unsubscribe":
{ Args: { "p_endpoint": string }; Returns: undefined
                           },
"quick_reply_delete":
{ Args: { "p_id": string }; Returns: undefined
                           },
"quick_reply_reorder":
{ Args: { "p_ids": (string)[] }; Returns: undefined
                           },
"quick_reply_upsert":
{ Args: { "p_body": string,"p_id": string,"p_title": string }; Returns: {
              "body": string,
"created_at": string,
"id": string,
"position": number,
"tenant_id": string,
"title": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "quick_replies"
        isOneToOne: true
        isSetofReturn: false
      } },
"reassign_customer":
{ Args: { "p_customer": string,"p_member": string }; Returns: {
              "amount": string | null,
"applied_at": string | null,
"appointment_day": string | null,
"appointment_time": string | null,
"assigned_to": string | null,
"attempts_in_round": number,
"birth_date": string | null,
"call_status": string,
"consent": boolean,
"created_at": string | null,
"full_name": string,
"id": string,
"last_note": string | null,
"last_outcome": string | null,
"missed_appointments": number,
"next_call_at": string,
"operator": string | null,
"phone": string,
"phone_alt": string | null,
"pipeline_stage": string | null,
"pool_count": number,
"returned_at": string | null,
"returned_reason": string | null,
"revive_active": boolean,
"revived_at": string | null,
"revived_by": string | null,
"source": string,
"source_detail": string | null,
"tenant_id": string,
"updated_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "customers"
        isOneToOne: true
        isSetofReturn: false
      } },
"reassign_customers":
{ Args: { "p_customers": (string)[],"p_member": string }; Returns: number
                           },
"release_customer":
{ Args: { "p_customer": string }; Returns: {
              "amount": string | null,
"applied_at": string | null,
"appointment_day": string | null,
"appointment_time": string | null,
"assigned_to": string | null,
"attempts_in_round": number,
"birth_date": string | null,
"call_status": string,
"consent": boolean,
"created_at": string | null,
"full_name": string,
"id": string,
"last_note": string | null,
"last_outcome": string | null,
"missed_appointments": number,
"next_call_at": string,
"operator": string | null,
"phone": string,
"phone_alt": string | null,
"pipeline_stage": string | null,
"pool_count": number,
"returned_at": string | null,
"returned_reason": string | null,
"revive_active": boolean,
"revived_at": string | null,
"revived_by": string | null,
"source": string,
"source_detail": string | null,
"tenant_id": string,
"updated_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "customers"
        isOneToOne: true
        isSetofReturn: false
      } },
"report_intake":
{ Args: { "p_from": string,"p_to": string }; Returns: Json
                           },
"report_range":
{ Args: { "p_from": string,"p_to": string }; Returns: Json
                           },
"report_range_member":
{ Args: { "p_from": string,"p_member": string,"p_to": string }; Returns: Json
                           },
"rescue_lost_customers":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"reset_member_pin":
{ Args: { "p_member": string }; Returns: undefined
                           },
"rules_summary_text":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"run_scheduled_distribution":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"set_appointment":
{ Args: { "p_customer": string,"p_day"?: string,"p_time"?: string }; Returns: {
              "amount": string | null,
"applied_at": string | null,
"appointment_day": string | null,
"appointment_time": string | null,
"assigned_to": string | null,
"attempts_in_round": number,
"birth_date": string | null,
"call_status": string,
"consent": boolean,
"created_at": string | null,
"full_name": string,
"id": string,
"last_note": string | null,
"last_outcome": string | null,
"missed_appointments": number,
"next_call_at": string,
"operator": string | null,
"phone": string,
"phone_alt": string | null,
"pipeline_stage": string | null,
"pool_count": number,
"returned_at": string | null,
"returned_reason": string | null,
"revive_active": boolean,
"revived_at": string | null,
"revived_by": string | null,
"source": string,
"source_detail": string | null,
"tenant_id": string,
"updated_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "customers"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_feature_flag":
{ Args: { "p_audience": string,"p_key": string,"p_member_ids"?: (string)[] }; Returns: {
              "audience": string,
"key": string,
"member_ids": (string)[],
"tenant_id": string,
"updated_at": string,
"updated_by": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "feature_flags"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_my_accent":
{ Args: { "p_color": string | null }; Returns: undefined
                           },
"set_my_auto_lock":
{ Args: { "p_minutes": number }; Returns: undefined
                           },
"set_my_auto_lock_mobile":
{ Args: { "p_minutes": number }; Returns: undefined
                           },
"set_my_messenger_push":
{ Args: { "p_enabled": boolean }; Returns: boolean
                           },
"set_my_pin":
{ Args: { "p_current_pin"?: string,"p_new": string }; Returns: undefined
                           },
"set_pipeline_stage":
{ Args: { "p_customer": string,"p_note"?: string,"p_stage": string }; Returns: {
              "amount": string | null,
"applied_at": string | null,
"appointment_day": string | null,
"appointment_time": string | null,
"assigned_to": string | null,
"attempts_in_round": number,
"birth_date": string | null,
"call_status": string,
"consent": boolean,
"created_at": string | null,
"full_name": string,
"id": string,
"last_note": string | null,
"last_outcome": string | null,
"missed_appointments": number,
"next_call_at": string,
"operator": string | null,
"phone": string,
"phone_alt": string | null,
"pipeline_stage": string | null,
"pool_count": number,
"returned_at": string | null,
"returned_reason": string | null,
"revive_active": boolean,
"revived_at": string | null,
"revived_by": string | null,
"source": string,
"source_detail": string | null,
"tenant_id": string,
"updated_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "customers"
        isOneToOne: true
        isSetofReturn: false
      } },
"set_push_prefs":
{ Args: { "p_appointment": boolean | null,"p_callback": boolean | null }; Returns: undefined
                           },
"set_push_settings":
{ Args: { "p_enabled": boolean | null,"p_lead": number | null }; Returns: undefined
                           },
"stock_cancel_purchase":
{ Args: { "p_id": string,"p_reason": string }; Returns: Json
                           },
"stock_cancel_sale":
{ Args: { "p_id": string,"p_reason": string }; Returns: Json
                           },
"stock_create_purchase":
{ Args: { "p_header": Json,"p_lines": Json }; Returns: Json
                           },
"stock_create_sale":
{ Args: { "p_header": Json,"p_lines": Json }; Returns: Json
                           },
"stock_customer_history":
{ Args: { "p_customer": string }; Returns: Json
                           },
"stock_delete_product":
{ Args: { "p_id": string }; Returns: undefined
                           },
"stock_list_stock":
{ Args: { "p_category"?: string,"p_limit"?: number,"p_offset"?: number }; Returns: Json
                           },
"stock_list_transactions":
{ Args: { "p_from"?: string,"p_kind"?: string,"p_limit"?: number,"p_offset"?: number,"p_status"?: string,"p_to"?: string }; Returns: Json
                           },
"stock_party_history":
{ Args: { "p_party": string }; Returns: Json
                           },
"stock_purchase_detail":
{ Args: { "p_id": string }; Returns: Json
                           },
"stock_reorder_categories":
{ Args: { "p_ids": (string)[] }; Returns: undefined
                           },
"stock_reorder_fields":
{ Args: { "p_category": string,"p_ids": (string)[] }; Returns: undefined
                           },
"stock_report":
{ Args: { "p_from": string,"p_to": string }; Returns: Json
                           },
"stock_sale_detail":
{ Args: { "p_id": string }; Returns: Json
                           },
"stock_save_category":
{ Args: { "p": Json }; Returns: Json
                           },
"stock_save_field":
{ Args: { "p": Json }; Returns: Json
                           },
"stock_save_party":
{ Args: { "p": Json }; Returns: Json
                           },
"stock_save_product":
{ Args: { "p": Json }; Returns: Json
                           },
"stock_search":
{ Args: { "p_limit"?: number,"p_q": string }; Returns: Json
                           },
"stock_summary":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"stock_unit_history":
{ Args: { "p_unit": string }; Returns: Json
                           },
"take_from_pool":
{ Args: { "p_customer": string }; Returns: {
              "amount": string | null,
"applied_at": string | null,
"appointment_day": string | null,
"appointment_time": string | null,
"assigned_to": string | null,
"attempts_in_round": number,
"birth_date": string | null,
"call_status": string,
"consent": boolean,
"created_at": string | null,
"full_name": string,
"id": string,
"last_note": string | null,
"last_outcome": string | null,
"missed_appointments": number,
"next_call_at": string,
"operator": string | null,
"phone": string,
"phone_alt": string | null,
"pipeline_stage": string | null,
"pool_count": number,
"returned_at": string | null,
"returned_reason": string | null,
"revive_active": boolean,
"revived_at": string | null,
"revived_by": string | null,
"source": string,
"source_detail": string | null,
"tenant_id": string,
"updated_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "customers"
        isOneToOne: true
        isSetofReturn: false
      } },
"tr_day_start":
{ Args: { "p_day": string }; Returns: string
                           },
"tr_today":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"transfer_open_work":
{ Args: { "p_day"?: string,"p_from": string,"p_to"?: string }; Returns: number
                           },
"unlock_with_pin":
{ Args: { "p_pin": string }; Returns: Json
                           },
"upcoming_birthdays":
{ Args: { "p_days"?: number }; Returns: {
              "birth_date": string,"customer_id": string,"days_left": number,"full_name": string
            }[]
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
