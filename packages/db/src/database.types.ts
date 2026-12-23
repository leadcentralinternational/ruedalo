export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

/**
 * Esquema tipado de PostgreSQL (Supabase) alineado con las migraciones 0001–0010.
 * Permite tipar consultas y RPCs en @ruedalo/web y @ruedalo/admin sin casts manuales.
 */
export interface Database {
  public: {
    Tables: {
      users: {
        Row: {
          id: string;
          email: string;
          full_name: string;
          admin_role: 'superadmin' | 'verifier' | 'operator';
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          email: string;
          full_name: string;
          admin_role?: 'superadmin' | 'verifier' | 'operator';
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['users']['Insert']>;
        Relationships: [];
      };
      clients: {
        Row: {
          id: string;
          user_mode: 'arrendatario' | 'anfitrion' | 'ambos';
          full_name: string;
          first_name: string | null;
          last_name: string | null;
          national_id_type: 'V' | 'E' | 'P' | null;
          national_id_number: string | null;
          national_id_expires_at: string | null;
          birth_date: string | null;
          phone_whatsapp: string | null;
          city: string | null;
          avatar_url: string | null;
          kyc_status: 'not_submitted' | 'pending_review' | 'approved' | 'rejected';
          kyc_rejection_reason: string | null;
          identity_status: 'not_submitted' | 'pending_review' | 'approved' | 'rejected';
          identity_rejection_reason: string | null;
          driving_status: 'not_submitted' | 'pending_review' | 'approved' | 'rejected';
          driving_rejection_reason: string | null;
          driver_license_number: string | null;
          driver_license_grade: string | null;
          driver_license_expires_at: string | null;
          medical_cert_number: string | null;
          medical_cert_expires_at: string | null;
          is_suspended: boolean;
          outstanding_debt_usd: number;
          attribution_first_touch: Json | null;
          payout_method_json: Json | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          user_mode?: 'arrendatario' | 'anfitrion' | 'ambos';
          full_name: string;
          first_name?: string | null;
          last_name?: string | null;
          national_id_type?: 'V' | 'E' | 'P' | null;
          national_id_number?: string | null;
          national_id_expires_at?: string | null;
          birth_date?: string | null;
          phone_whatsapp?: string | null;
          city?: string | null;
          avatar_url?: string | null;
          kyc_status?: 'not_submitted' | 'pending_review' | 'approved' | 'rejected';
          kyc_rejection_reason?: string | null;
          identity_status?: 'not_submitted' | 'pending_review' | 'approved' | 'rejected';
          identity_rejection_reason?: string | null;
          driving_status?: 'not_submitted' | 'pending_review' | 'approved' | 'rejected';
          driving_rejection_reason?: string | null;
          driver_license_number?: string | null;
          driver_license_grade?: string | null;
          driver_license_expires_at?: string | null;
          medical_cert_number?: string | null;
          medical_cert_expires_at?: string | null;
          is_suspended?: boolean;
          outstanding_debt_usd?: number;
          attribution_first_touch?: Json | null;
          payout_method_json?: Json | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['clients']['Insert']>;
        Relationships: [];
      };
      kyc_documents: {
        Row: {
          id: string;
          user_id: string;
          doc_type:
            | 'id_front'
            | 'id_back'
            | 'license_front'
            | 'license_back'
            | 'selfie_with_id'
            | 'medical_cert';
          storage_path: string;
          status: 'pending_review' | 'approved' | 'rejected';
          expires_at: string | null;
          reviewer_note: string | null;
          metadata_json: Json | null;
          reviewed_by: string | null;
          reviewed_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          doc_type:
            | 'id_front'
            | 'id_back'
            | 'license_front'
            | 'license_back'
            | 'selfie_with_id'
            | 'medical_cert';
          storage_path: string;
          status?: 'pending_review' | 'approved' | 'rejected';
          expires_at?: string | null;
          reviewer_note?: string | null;
          metadata_json?: Json | null;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['kyc_documents']['Insert']>;
        Relationships: [];
      };
      vehicles: {
        Row: {
          id: string;
          host_id: string;
          status:
            | 'draft'
            | 'pending_review'
            | 'price_pending_host'
            | 'approved'
            | 'paused'
            | 'rejected'
            | 'suspended';
          make: string;
          model: string;
          year: number;
          plate: string;
          color: string | null;
          body_type: 'sedan' | 'suv' | '4x4' | 'pickup' | 'hatchback' | 'van';
          transmission: 'automatic' | 'manual';
          fuel_type: string | null;
          seats: number;
          current_odometer_km: number;
          city: string;
          zone: string | null;
          exact_address: string | null;
          delivery_available: boolean;
          airport_delivery_available: boolean;
          delivery_fee_usd: number;
          daily_rate_usd: number;
          weekly_discount_pct: number;
          monthly_discount_pct: number;
          security_deposit_usd: number;
          daily_km_limit: number | null;
          extra_km_fee_usd: number | null;
          min_trip_days: number;
          max_trip_days: number;
          min_advance_hours: number;
          rules_json: Json | null;
          description: string | null;
          kyv_rejection_reason: string | null;
          terms_accepted_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          host_id: string;
          status?: Database['public']['Tables']['vehicles']['Row']['status'];
          make: string;
          model: string;
          year: number;
          plate: string;
          color?: string | null;
          body_type: 'sedan' | 'suv' | '4x4' | 'pickup' | 'hatchback' | 'van';
          transmission: 'automatic' | 'manual';
          fuel_type?: string | null;
          seats?: number;
          current_odometer_km?: number;
          city: string;
          zone?: string | null;
          exact_address?: string | null;
          delivery_available?: boolean;
          airport_delivery_available?: boolean;
          delivery_fee_usd?: number;
          daily_rate_usd: number;
          weekly_discount_pct?: number;
          monthly_discount_pct?: number;
          security_deposit_usd?: number;
          daily_km_limit?: number | null;
          extra_km_fee_usd?: number | null;
          min_trip_days?: number;
          max_trip_days?: number;
          min_advance_hours?: number;
          rules_json?: Json | null;
          description?: string | null;
          kyv_rejection_reason?: string | null;
          terms_accepted_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['vehicles']['Insert']>;
        Relationships: [];
      };
      vehicle_photos: {
        Row: {
          id: string;
          vehicle_id: string;
          object_key: string;
          public_url: string;
          is_cover: boolean;
          sort_order: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          vehicle_id: string;
          object_key: string;
          public_url: string;
          is_cover?: boolean;
          sort_order?: number;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['vehicle_photos']['Insert']>;
        Relationships: [];
      };
      vehicle_documents: {
        Row: {
          id: string;
          vehicle_id: string;
          doc_type: string;
          storage_path: string;
          expires_at: string | null;
          status: 'pending_review' | 'approved' | 'rejected';
          reviewer_note: string | null;
          reviewed_by: string | null;
          reviewed_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          vehicle_id: string;
          doc_type: string;
          storage_path: string;
          expires_at?: string | null;
          status?: 'pending_review' | 'approved' | 'rejected';
          reviewer_note?: string | null;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['vehicle_documents']['Insert']>;
        Relationships: [];
      };
      bookings: {
        Row: {
          id: string;
          booking_code: string;
          vehicle_id: string;
          guest_id: string;
          host_id: string;
          trip_range: string;
          status:
            | 'requested'
            | 'pending_payment'
            | 'payment_under_review'
            | 'confirmed'
            | 'in_progress'
            | 'completed'
            | 'disputed'
            | 'closed'
            | 'cancelled'
            | 'rejected'
            | 'expired';
          pickup_type: 'host_location' | 'airport' | 'delivery';
          pickup_address: string | null;
          days_count: number;
          daily_rate_usd: number;
          subtotal_usd: number;
          discount_usd: number;
          extras_usd: number;
          delivery_fee_usd: number;
          guest_service_fee_usd: number;
          host_commission_usd: number;
          security_deposit_usd: number;
          total_payable_usd: number;
          host_net_payout_usd: number;
          payment_deadline_at: string | null;
          host_response_deadline_at: string | null;
          dispute_window_ends_at: string | null;
          contract_pdf_path: string | null;
          attribution_last_touch: Json | null;
          cancelled_by: string | null;
          cancellation_reason: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          booking_code: string;
          vehicle_id: string;
          guest_id: string;
          host_id: string;
          trip_range: string;
          status?: Database['public']['Tables']['bookings']['Row']['status'];
          pickup_type?: 'host_location' | 'airport' | 'delivery';
          pickup_address?: string | null;
          days_count: number;
          daily_rate_usd: number;
          subtotal_usd: number;
          discount_usd?: number;
          extras_usd?: number;
          delivery_fee_usd?: number;
          guest_service_fee_usd: number;
          host_commission_usd: number;
          security_deposit_usd: number;
          total_payable_usd: number;
          host_net_payout_usd: number;
          cancelled_by?: string | null;
          cancellation_reason?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['bookings']['Insert']>;
        Relationships: [];
      };
      booking_inspections: {
        Row: {
          id: string;
          booking_id: string;
          inspection_type: 'check_in' | 'check_out';
          odometer_km: number;
          fuel_level_eighths: number;
          notes: string | null;
          photos_json: Json;
          license_verified_by_host: boolean;
          confirmed_by_host_at: string | null;
          confirmed_by_guest_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          booking_id: string;
          inspection_type: 'check_in' | 'check_out';
          odometer_km: number;
          fuel_level_eighths: number;
          notes?: string | null;
          photos_json?: Json;
          license_verified_by_host?: boolean;
          confirmed_by_host_at?: string | null;
          confirmed_by_guest_at?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['booking_inspections']['Insert']>;
        Relationships: [];
      };
      payments: {
        Row: {
          id: string;
          booking_id: string;
          user_id: string;
          method: string;
          mode: 'manual_assisted' | 'automated_gateway';
          amount_usd: number;
          amount_ves: number | null;
          bcv_rate_applied: number | null;
          reference_code: string | null;
          payer_bank: string | null;
          payer_phone: string | null;
          payer_national_id: string | null;
          receipt_storage_path: string | null;
          provider_tx_id: string | null;
          idempotency_key: string | null;
          status: 'pending' | 'under_review' | 'verified' | 'rejected' | 'refunded' | 'failed';
          verified_by: string | null;
          verified_at: string | null;
          rejection_reason: string | null;
          paid_at_date: string | null;
          terms_accepted_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          booking_id: string;
          user_id: string;
          method: string;
          mode?: 'manual_assisted' | 'automated_gateway';
          amount_usd: number;
          reference_code?: string | null;
          receipt_storage_path?: string | null;
          status?: Database['public']['Tables']['payments']['Row']['status'];
          paid_at_date?: string | null;
          terms_accepted_at?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['payments']['Insert']>;
        Relationships: [];
      };
      payment_methods: {
        Row: {
          id: string;
          name: string;
          is_active: boolean;
          fields_json: Json;
          config_json: Json;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          is_active?: boolean;
          fields_json?: Json;
          config_json?: Json;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['payment_methods']['Insert']>;
        Relationships: [];
      };
      payouts: {
        Row: {
          id: string;
          booking_id: string;
          recipient_id: string;
          payout_type: 'host_settlement' | 'deposit_refund' | 'trip_refund';
          method: string;
          amount_usd: number;
          amount_ves: number | null;
          bcv_rate_applied: number | null;
          reference_code: string | null;
          receipt_storage_path: string | null;
          status: 'pending' | 'completed' | 'failed';
          recipient_account_json: Json | null;
          processed_by: string | null;
          processed_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          booking_id: string;
          recipient_id: string;
          payout_type: 'host_settlement' | 'deposit_refund' | 'trip_refund';
          method: string;
          amount_usd: number;
          reference_code?: string | null;
          status?: 'pending' | 'completed' | 'failed';
          recipient_account_json?: Json | null;
          processed_by?: string | null;
          processed_at?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['payouts']['Insert']>;
        Relationships: [];
      };
      ledger_entries: {
        Row: {
          id: string;
          booking_id: string;
          user_id: string;
          entry_type:
            | 'rental_charge'
            | 'deposit_hold'
            | 'deposit_release'
            | 'deposit_retention'
            | 'platform_fee'
            | 'host_earning'
            | 'host_payout'
            | 'refund'
            | 'dispute_adjustment';
          amount_usd: number;
          description: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          booking_id: string;
          user_id: string;
          entry_type: Database['public']['Tables']['ledger_entries']['Row']['entry_type'];
          amount_usd: number;
          description?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Update: never;
        Relationships: [];
      };
      disputes: {
        Row: {
          id: string;
          dispute_code: string;
          booking_id: string;
          opened_by: string;
          opened_by_role: 'host' | 'guest';
          against_user_id: string;
          category:
            | 'damage'
            | 'fuel_shortage'
            | 'extra_mileage'
            | 'late_return'
            | 'cleaning_or_smoking'
            | 'vehicle_condition'
            | 'no_show_or_cancellation'
            | 'other';
          status:
            | 'open'
            | 'awaiting_response'
            | 'under_review'
            | 'resolved_host_favor'
            | 'resolved_guest_favor'
            | 'resolved_split'
            | 'dismissed';
          claimed_amount_usd: number;
          description: string;
          response_deadline_at: string | null;
          retained_deposit_usd: number | null;
          refunded_deposit_usd: number | null;
          excess_debt_usd: number | null;
          resolution_notes: string | null;
          resolved_by: string | null;
          resolved_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          dispute_code: string;
          booking_id: string;
          opened_by: string;
          opened_by_role: 'host' | 'guest';
          against_user_id: string;
          category: Database['public']['Tables']['disputes']['Row']['category'];
          status?: Database['public']['Tables']['disputes']['Row']['status'];
          claimed_amount_usd: number;
          description: string;
          retained_deposit_usd?: number | null;
          refunded_deposit_usd?: number | null;
          resolution_notes?: string | null;
          resolved_by?: string | null;
          resolved_at?: string | null;
        };
        Update: Partial<Database['public']['Tables']['disputes']['Insert']>;
        Relationships: [];
      };
      notifications: {
        Row: {
          id: string;
          user_id: string;
          type: string;
          title: string;
          body: string;
          link_url: string | null;
          read_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          type: string;
          title: string;
          body: string;
          link_url?: string | null;
          read_at?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['notifications']['Insert']>;
        Relationships: [];
      };
      messages: {
        Row: {
          id: string;
          booking_id: string;
          sender_id: string;
          body: string;
          read_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          booking_id: string;
          sender_id: string;
          body: string;
          read_at?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['messages']['Insert']>;
        Relationships: [];
      };
      system_settings: {
        Row: {
          key: string;
          value_json: Json;
          updated_by: string | null;
          updated_at: string;
        };
        Insert: {
          key: string;
          value_json: Json;
          updated_by?: string | null;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['system_settings']['Insert']>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      is_admin: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      sync_expired_kyc_for_client: {
        Args: { p_client_id: string };
        Returns: undefined;
      };
      get_vehicle_unavailable_ranges: {
        Args: { p_vehicle_ids?: string[] | null };
        Returns: { vehicle_id: string; start_at: string; end_at: string }[];
      };
      get_booking_counterpart_contact: {
        Args: { p_booking_id: string };
        Returns: { full_name: string; phone_whatsapp: string | null }[];
      };
      check_plate_exists: {
        Args: { p_plate: string };
        Returns: boolean;
      };
      create_booking_with_payment: {
        Args: {
          p_vehicle_id: string;
          p_start_date: string;
          p_end_date: string;
          p_protection_plan: string;
          p_payment_method: string;
          p_reference_code: string;
          p_paid_at_date: string;
          p_receipt_storage_path: string;
          p_booking_code?: string | null;
        };
        Returns: Json;
      };
      run_daily_maintenance: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

export type PublicTableName = keyof Database['public']['Tables'];
export type TableRow<T extends PublicTableName> = Database['public']['Tables'][T]['Row'];
export type TableInsert<T extends PublicTableName> = Database['public']['Tables'][T]['Insert'];
export type TableUpdate<T extends PublicTableName> = Database['public']['Tables'][T]['Update'];
